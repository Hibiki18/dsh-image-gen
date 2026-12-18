import { createService } from './lib/service.js'
import { definitions } from './lib/tools.js'
import { handlerFor } from './lib/http.js'
import { PREFIX } from './lib/catalog.js'

export const name = 'dsh-image-gen'
export const inject = ['credentials']
export function apply(ctx) {
  const service = createService(ctx)
  ctx.effect(() => () => service.dispose())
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
