import { createService } from './lib/service.js'
import { imageSkillProvider } from './lib/skill.js'
import { definitions } from './lib/tools.js'
import { handlerFor } from './lib/http.js'
import { PREFIX } from './lib/catalog.js'
import { installStudio } from './mobile/studio.js'
export { Config } from './mobile/config.js'

export const name = 'dsh-image-gen'
export const inject = ['credentials']
export function apply(ctx) {
  const service = createService(ctx)
  ctx.effect(() => () => service.dispose())
  ctx.inject(['dshGo'], (scope) => {
    scope.effect(() => installStudio(scope, service))
  })
  ctx.inject(['skills'], (scope) => {
    // DSH 注册表通过 Cordis 作用域回收提供方，未启用技能服务时工具仍独立工作。
    scope.skills.registerProvider(imageSkillProvider)
  })
  ctx.inject(['tools'], (scope) => {
    for (const tool of definitions(service)) scope.tools.register(tool)
  })
  ctx.inject(['webServer'], (scope) => {
    scope.effect(() =>
      scope.webServer.register({
        kind: 'prefix',
        path: PREFIX,
        auth: 'required',
        handler: handlerFor(service),
      })
    )
  })
}
