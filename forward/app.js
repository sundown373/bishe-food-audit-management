// app.js
App({
  onLaunch() {
    const logs = wx.getStorageSync('logs') || []
    logs.unshift(Date.now())
    wx.setStorageSync('logs', logs)
    wx.login({ success: res => {} })
  },
  globalData: {
    userInfo: null,
    baseUrl: 'https://api.foodinspectbishe.online'
  },
  /** 将相对或后端返回的图片路径转为可访问的完整 URL（小程序需完整域名） */
  toFullImageUrl(url) {
    if (!url || typeof url !== 'string') return url || ''
    if (url.indexOf('http') === 0) return url
    const base = (this.globalData.baseUrl || 'https://api.foodinspectbishe.online').replace(/\/$/, '')
    return base + (url.indexOf('/') === 0 ? url : '/' + url)
  },
  /** 将一组图片 URL 转为完整 URL 数组 */
  toFullImageUrls(arr) {
    if (!Array.isArray(arr)) return []
    return arr.map(u => this.toFullImageUrl(u)).filter(Boolean)
  }
})
