import assert from 'node:assert/strict'
import { beforeEach, describe, it, vi } from 'vitest'
import sinon from 'sinon'

const MODULE_PATH = '../../app/src/TrackChangesController.mjs'

const projectId = '507f191e810c19729de860ea'
const docId = '507f191e810c19729de860eb'
const threadId = '507f191e810c19729de860ec'
const messageId = '507f191e810c19729de860ed'
const userId = '507f191e810c19729de860ee'

describe('TrackChangesController', () => {
  beforeEach(async ctx => {
    ctx.ChatApiHandler = { promises: {} }
    ctx.ChatManager = { promises: {} }
    ctx.AuthorizationManager = { promises: {} }
    ctx.TokenAccessHandler = { getRequestToken: sinon.stub().returns(null) }
    ctx.HttpErrorHandler = { forbidden: sinon.stub() }
    ctx.EditorRealTimeController = { emitToRoom: sinon.stub() }
    ctx.SessionManager = { getLoggedInUserId: sinon.stub().returns(userId) }
    ctx.UserInfoManager = { promises: {} }
    ctx.UserInfoController = { formatPersonalInfo: sinon.stub().returns({ id: userId }) }
    ctx.DocstoreManager = { promises: {} }
    ctx.DocumentUpdaterHandler = { promises: {} }
    ctx.Project = { findById: sinon.stub(), updateOne: sinon.stub() }
    ctx.next = sinon.stub()
    ctx.res = {
      json: sinon.stub(),
      sendStatus: sinon.stub(),
    }

    vi.doMock('../../../../app/src/Features/Chat/ChatApiHandler.mjs', () => ({
      default: ctx.ChatApiHandler,
    }))
    vi.doMock('../../../../app/src/Features/Chat/ChatManager.mjs', () => ({
      default: ctx.ChatManager,
    }))
    vi.doMock('../../../../app/src/Features/Authorization/AuthorizationManager.mjs', () => ({
      default: ctx.AuthorizationManager,
    }))
    vi.doMock('../../../../app/src/Features/TokenAccess/TokenAccessHandler.mjs', () => ({
      default: ctx.TokenAccessHandler,
    }))
    vi.doMock('../../../../app/src/Features/Errors/HttpErrorHandler.mjs', () => ({
      default: ctx.HttpErrorHandler,
    }))
    vi.doMock('../../../../app/src/Features/Editor/EditorRealTimeController.mjs', () => ({
      default: ctx.EditorRealTimeController,
    }))
    vi.doMock('../../../../app/src/Features/Authentication/SessionManager.mjs', () => ({
      default: ctx.SessionManager,
    }))
    vi.doMock('../../../../app/src/Features/User/UserInfoManager.mjs', () => ({
      default: ctx.UserInfoManager,
    }))
    vi.doMock('../../../../app/src/Features/User/UserInfoController.mjs', () => ({
      default: ctx.UserInfoController,
    }))
    vi.doMock('../../../../app/src/Features/Docstore/DocstoreManager.mjs', () => ({
      default: ctx.DocstoreManager,
    }))
    vi.doMock('../../../../app/src/Features/DocumentUpdater/DocumentUpdaterHandler.mjs', () => ({
      default: ctx.DocumentUpdaterHandler,
    }))
    vi.doMock('../../../../app/src/models/Project.mjs', () => ({
      Project: ctx.Project,
    }))
    vi.doMock('p-limit', () => ({ default: () => fn => fn() }))

    ctx.controller = (await import(MODULE_PATH)).default
  })

  it('loads and enriches project threads', async ctx => {
    const threads = { [threadId]: { messages: [] } }
    ctx.ChatApiHandler.promises.getThreads = sinon.stub().resolves(threads)
    ctx.ChatManager.promises.injectUserInfoIntoThreads = sinon.stub().resolves()

    await ctx.controller.getThreads(
      { params: { project_id: projectId } },
      ctx.res,
      ctx.next
    )

    sinon.assert.calledWithExactly(ctx.ChatApiHandler.promises.getThreads, projectId)
    sinon.assert.calledWithExactly(
      ctx.ChatManager.promises.injectUserInfoIntoThreads,
      threads
    )
    sinon.assert.calledWithExactly(ctx.res.json, threads)
    sinon.assert.notCalled(ctx.next)
  })

  it('merges the review panel track-changes state and broadcasts it', async ctx => {
    ctx.Project.findById = sinon.stub().returns({
      lean: sinon.stub().resolves({
        track_changes: {
          [userId]: false,
          other_user: true,
          __guests__: false,
        },
      }),
    })
    ctx.Project.updateOne = sinon.stub().returns({
      exec: sinon.stub().resolves(),
    })

    await ctx.controller.trackChanges(
      {
        params: { project_id: projectId },
        body: {
          on_for: { [userId]: true },
          on_for_guests: true,
        },
      },
      ctx.res,
      ctx.next
    )

    sinon.assert.calledWithExactly(
      ctx.Project.updateOne,
      { _id: projectId },
      {
        track_changes: {
          other_user: true,
          [userId]: true,
          __guests__: true,
        },
      }
    )
    sinon.assert.calledWithExactly(
      ctx.EditorRealTimeController.emitToRoom,
      projectId,
      'toggle-track-changes',
      {
        other_user: true,
        [userId]: true,
        __guests__: true,
      }
    )
    sinon.assert.calledWithExactly(ctx.res.sendStatus, 204)
    sinon.assert.notCalled(ctx.next)
  })

  it('sends a comment and emits the current socket event', async ctx => {
    const message = { id: messageId, user_id: userId }
    const user = { _id: userId }
    ctx.ChatApiHandler.promises.sendComment = sinon.stub().resolves(message)
    ctx.UserInfoManager.promises.getPersonalInfo = sinon.stub().resolves(user)

    await ctx.controller.sendComment(
      {
        params: { project_id: projectId, thread_id: threadId },
        body: { content: 'Please review this paragraph' },
        session: {},
      },
      ctx.res,
      ctx.next
    )

    sinon.assert.calledWithExactly(
      ctx.ChatApiHandler.promises.sendComment,
      projectId,
      threadId,
      userId,
      'Please review this paragraph'
    )
    sinon.assert.calledWithExactly(ctx.UserInfoManager.promises.getPersonalInfo, userId)
    sinon.assert.calledWithExactly(ctx.UserInfoController.formatPersonalInfo, user)
    sinon.assert.calledWithExactly(
      ctx.EditorRealTimeController.emitToRoom,
      projectId,
      'new-comment',
      threadId,
      message
    )
    sinon.assert.calledWithExactly(ctx.res.sendStatus, 204)
    sinon.assert.notCalled(ctx.next)
  })

  it('resolves a thread in chat and document-updater', async ctx => {
    const user = { _id: userId }
    ctx.ChatApiHandler.promises.resolveThread = sinon.stub().resolves()
    ctx.DocumentUpdaterHandler.promises.resolveThread = sinon.stub().resolves()
    ctx.UserInfoManager.promises.getPersonalInfo = sinon.stub().resolves(user)

    await ctx.controller.resolveThread(
      {
        params: { project_id: projectId, doc_id: docId, thread_id: threadId },
        body: {},
        session: {},
      },
      ctx.res,
      ctx.next
    )

    sinon.assert.calledWithExactly(
      ctx.ChatApiHandler.promises.resolveThread,
      projectId,
      threadId,
      userId
    )
    sinon.assert.calledWithExactly(
      ctx.DocumentUpdaterHandler.promises.resolveThread,
      projectId,
      docId,
      threadId,
      userId
    )
    sinon.assert.calledWithExactly(
      ctx.EditorRealTimeController.emitToRoom,
      projectId,
      'resolve-thread',
      threadId,
      { id: userId }
    )
    sinon.assert.calledWithExactly(ctx.res.sendStatus, 204)
    sinon.assert.notCalled(ctx.next)
  })

  it('rejects malformed route ids before calling downstream services', async ctx => {
    ctx.ChatApiHandler.promises.getThreads = sinon.stub()

    await ctx.controller.getThreads(
      { params: { project_id: '../etc' } },
      ctx.res,
      ctx.next
    )

    sinon.assert.calledOnce(ctx.next)
    assert.equal(ctx.next.firstCall.args[0]?.name, 'InvalidParamsError')
    sinon.assert.notCalled(ctx.ChatApiHandler.promises.getThreads)
    sinon.assert.notCalled(ctx.res.json)
  })
})
