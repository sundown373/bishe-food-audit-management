var app = getApp();
Page({
  data: { userInfo: null, stores: [], storeIndex: 0, code: '', loading: false, resultMsg: '' },
  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) { wx.showToast({ title: '请先登录', icon: 'none' }); setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500); return; }
    this.setData({ userInfo: userInfo }); this.loadStores();
  },
  onShow: function () { var userInfo = wx.getStorageSync('userInfo'); if (userInfo) this.setData({ userInfo: userInfo }); },
  loadStores: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this; var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    wx.request({ url: baseUrl + '/api/stores', method: 'GET', data: { manager_id: userInfo.id }, success: function (res) { that.setData({ stores: (res.data && res.data.data) || [] }); } });
  },
  onStoreChange: function (e) { var idx = e.detail && e.detail.value != null ? Number(e.detail.value) : 0; this.setData({ storeIndex: idx, resultMsg: '' }); },
  onCodeInput: function (e) { this.setData({ code: (e.detail && e.detail.value) || '', resultMsg: '' }); },
  getCurrentStore: function () { var list = this.data.stores || []; var idx = this.data.storeIndex || 0; return list[idx] || null; },
  doVerify: function (codeStr) {
    var store = this.getCurrentStore();
    if (!store) { wx.showToast({ title: '请先选择或等待店铺加载', icon: 'none' }); return; }
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000'; var userInfo = this.data.userInfo; var that = this;
    this.setData({ loading: true, resultMsg: '' });
    wx.request({
      url: baseUrl + '/api/coupons/verify', method: 'POST', header: { 'content-type': 'application/json' },
      data: { code: (codeStr || this.data.code || '').trim(), store_id: store.id, user_id: userInfo.id },
      success: function (res) {
        that.setData({ loading: false });
        if (res.data && res.data.code === 200) { that.setData({ code: '', resultMsg: '核销成功！金额 ¥' + (res.data.data && res.data.data.amount) }); wx.showToast({ title: '核销成功', icon: 'success' }); }
        else { that.setData({ resultMsg: (res.data && res.data.message) || '核销失败' }); wx.showToast({ title: (res.data && res.data.message) || '核销失败', icon: 'none' }); }
      },
      fail: function () { that.setData({ loading: false, resultMsg: '网络错误' }); wx.showToast({ title: '网络错误', icon: 'none' }); }
    });
  },
  submitVerify: function () { var code = (this.data.code || '').trim(); if (!code) { wx.showToast({ title: '请输入优惠券码', icon: 'none' }); return; } this.doVerify(code); },
  scanVerify: function () { var that = this; wx.scanCode({ success: function (res) { var code = (res.result || '').trim(); if (code) that.doVerify(code); else wx.showToast({ title: '未识别到内容', icon: 'none' }); }, fail: function () { wx.showToast({ title: '扫码取消或失败', icon: 'none' }); } }); },
  goTab: function (e) { var url = e.currentTarget.dataset.url; if (url) wx.redirectTo({ url: url }); },
});
