import React from 'react'
import { Panel } from './Studio.jsx'
import { Icon, Btn } from './shared.jsx'
import { selectApproval, Approval, resultEvent, Result } from './conversation.jsx'
import { NODE } from '../lib/catalog.js'
import cards from './cards.css'
import css from './style.css'
import responseStyles from './response.css'

const name = 'dsh-image-gen'
const title = () => '图片创作'
function apply(ctx) {
  // 桌面宿主提供原生选择器，其他界面保留手动输入。
  const pickDirectory = async () => {
    const native = globalThis.__DSH_DIRECTORY_PICKER__
    if (native?.pick) return native.pick()
    const workspace = ctx.get?.('uiWorkspace')
    if (workspace?.pickDirectory) return workspace.pickDirectory()
    throw new Error('当前客户端没有目录选择器。')
  }
  ctx.effect(() => {
    const style = document.createElement('style')
    style.textContent = css + cards + responseStyles
    document.head.append(style)
    return () => style.remove()
  })
  ctx.inject(['sidebarRight', 'sidebarRightTabs'], (scope) => {
    scope.effect(() =>
      scope.sidebarRightTabs.register({
        id: name,
        kind: name,
        priority: 'extension',
        title,
        guide: [
          {
            id: 'studio',
            order: 35,
            title,
            description: () => '文生图、参考图编辑和创作历史',
            icon: () => <Icon size={23} />,
          },
        ],
      })
    )
    scope.slots.inject('sidebar.right.pane.tab', () =>
      scope.slots.register({ name: 'sidebar.right.pane.tab', key: name }, () => (
        <Panel pickDirectory={pickDirectory} />
      ))
    )
    scope.slots.inject('conversation.composer.dock', () =>
      scope.slots.register({ name: 'conversation.composer.dock', id: name, order: 4, label: '图片创作' }, () => (
        <span className="ig ig-launch">
          <Btn
            title="打开图片创作"
            icon="art"
            className="ig-quiet"
            onClick={() => scope.sidebarRight.openTab(name)}
          >
            生图
          </Btn>
        </span>
      ))
    )
  })
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register({ name: 'settings.section', id: name, order: 47, label: title }, () => (
      <Panel settings pickDirectory={pickDirectory} />
    ))
  )
  ctx.inject(['uiConversation'], (scope) => {
    scope.uiConversation.events.register(resultEvent)
    scope.slots.inject('conversation.chat.node', () =>
      scope.slots.register({ name: 'conversation.chat.node', key: NODE }, Result)
    )
  })
  ctx.slots.inject('conversation.composer', () =>
    ctx.slots.register({ name: 'conversation.composer', priority: 0, select: selectApproval }, (props) => (
      <Approval key={props.matched.pending.key} matched={props.matched} />
    ))
  )
}
export default { name, inject: ['slots'], apply }
