/**
 * 主题：跟随系统 / 亮 / 暗。
 *
 * 为什么单独一个文件：首屏必须在渲染前把 data-theme 定下来（否则先亮后暗闪一下），
 * 所以它用 <script> 同步加载；而颜色本身只存在 tokens.css 里，这里不碰任何颜色值。
 *
 * 约定：
 *   <html data-theme="light|dark">     实际生效的主题（CSS 只认这个）
 *   <html data-theme-pref="auto|light|dark">  用户选的那档（auto = 跟随系统）
 *   <html style="color-scheme">        给原生控件（滚动条、标题栏、表单控件）定明暗；
 *                                      不设的话暗色页面上会挂一条浅色原生滚动条（DSH 同款做法）
 *   localStorage['lingcub.theme']      持久化选择；读不到就当 auto
 *   地址栏 `?theme=light|dark`          这一次强制指定（截图/分享用，不写入 localStorage）
 */
;(function () {
  var KEY = 'lingcub.theme'
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  var pref = 'auto'
  var forced = null
  try {
    var q = new URLSearchParams(window.location ? window.location.search : '').get('theme')
    if (q === 'light' || q === 'dark') forced = q
  } catch (e) {
    /* 老环境没有 URLSearchParams：忽略，按用户选择走 */
  }
  try {
    var saved = localStorage.getItem(KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'auto') pref = saved
  } catch (e) {
    /* 隐私模式下读不到 localStorage：按跟随系统走 */
  }

  function resolve(p) {
    if (forced) return forced
    if (p === 'light' || p === 'dark') return p
    return mq && mq.matches ? 'dark' : 'light'
  }

  function apply() {
    var root = document.documentElement
    var theme = resolve(pref)
    root.setAttribute('data-theme', theme)
    root.setAttribute('data-theme-pref', pref)
    // 原生控件的明暗由 color-scheme 决定，跟 CSS 变量是两套：只改 data-theme 会让
    // 滚动条、标题栏继续按系统的亮色画
    root.style.colorScheme = theme
  }

  apply()

  window.LingcubTheme = {
    /** 用户选的那档 */
    pref: function () {
      return forced || pref
    },
    /** 实际生效的 light / dark */
    theme: function () {
      return resolve(pref)
    },
    set: function (next) {
      forced = null // 手动点了就以手动为准，别再被地址栏钉住
      pref = next === 'light' || next === 'dark' ? next : 'auto'
      try {
        localStorage.setItem(KEY, pref)
      } catch (e) {
        /* 存不了也要让这一次生效 */
      }
      apply()
      window.dispatchEvent(new CustomEvent('lingcub:theme', { detail: { pref: pref, theme: resolve(pref) } }))
    },
  }

  // 选了「跟随系统」时，系统切换要立刻跟上
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', function () {
      if (pref === 'auto') {
        apply()
        window.dispatchEvent(new CustomEvent('lingcub:theme', { detail: { pref: pref, theme: resolve(pref) } }))
      }
    })
  }
})()
