// 启动页只依赖 DSH Go 注入的公开 API。先提供可操作的原生返回入口，再加载完整界面。
(function () {
  'use strict'
  var api, instance, snapshot, theme, initialized = false, attempts = 0, timer
  var status = document.getElementById('studio')
  var back = document.getElementById('classic')
  function warn() {
    status.textContent = '画布未能启动，请改用原生面板。'
  }
  back.onclick = function () {
    if (!api) return warn()
    api.invoke('classic', {}).catch(warn)
  }

  // 画布数据可能先于样式和控件脚本到达，只保留最新快照。任何失败都不重放业务操作。
  function mount() {
    if (!instance || !initialized) return
    try {
      instance(api, theme, snapshot)
      instance = null
      clearTimeout(slow)
    } catch (_) {
      warn()
    }
  }
  window.startImageStudio = function (fn) {
    instance = fn
    mount()
  }
  var slow = setTimeout(function () { if (initialized) warn() }, 4000)
  function connect() {
    if (initialized) return
    if (++attempts > 24) return warn()
    timer = setTimeout(connect, 180)
    if (!window.dshCanvas) return
    if (!api) {
      api = window.dshCanvas
      api.onPatch(function (p) { snapshot = p.data })
      api.onTheme(function (t) { theme = t })
      api.onInit(function (p) {
        if (initialized) return
        initialized = true
        clearTimeout(timer)
        snapshot = p.data || snapshot
        theme = p.theme || theme
        mount()
      })
    }
    // 原生消息通道尚未就绪时 ready() 可能静默丢失，收到 init 即停止重试。
    if (!initialized) api.ready()
  }
  connect()
})()
