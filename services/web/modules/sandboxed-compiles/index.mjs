import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'

/** @import { WebModule } from "../../types/web-module" */

logger.debug({}, 'Enable LCPU sandboxed compile image catalog')

function parseEnvCatalog() {
  const images = []
  const prefix = 'TEX_LIVE_SANDBOX_COMPILE__'

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith(prefix) || !value) {
      continue
    }

    const suffix = key.slice(prefix.length)
    const separatorIndex = suffix.lastIndexOf('__')
    if (separatorIndex <= 0) {
      continue
    }

    const id = suffix.slice(0, separatorIndex)
    const field = suffix.slice(separatorIndex + 2)
    const existing = images.find(image => image.id === id) || { id }

    if (field === 'IMAGE') {
      existing.image = value
    } else if (field === 'NAME') {
      existing.name = value
    }
  }

  return images
    .filter(image => image.id && image.image)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

if (process.env.SANDBOXED_COMPILES === 'true' || process.env.DOCKER_RUNNER === 'true') {
  const catalog = parseEnvCatalog()

  if (catalog.length > 0) {
    Settings.imageRoot = ''
    Settings.allowedImageNames = catalog.map(image => {
      const fullImage = image.image
      const bareImageName = fullImage.split('/').pop()
      return {
        id: image.id,
        imageName: bareImageName,
        imageDesc: image.name || bareImageName.split(':')[1] || bareImageName,
        fullImage,
      }
    })

    const defaultImage = process.env.TEX_LIVE_DOCKER_IMAGE || catalog[0].image
    process.env.TEX_LIVE_DOCKER_IMAGE = defaultImage
    Settings.currentImageName = defaultImage
  }
}

/** @type {WebModule} */
const sandboxedCompilesModule = {}

export default sandboxedCompilesModule
