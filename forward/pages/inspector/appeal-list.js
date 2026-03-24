var app = getApp();

Page({
  data: {
    userInfo: null,
    list: [],
    loading: true,
    empty: false,
  },

  onShow: function () {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id || u.role_type !== 4) {
      wx.showToast({ title: '请使用第三方质检账号登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: u });
    this.loadList();
  },

  loadList: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    this.setData({ loading: true });
    var hqId = wx.getStorageSync('inspectorHqId');
    wx.request({
      url: baseUrl + '/api/appeals',
      method: 'GET',
      data: hqId ? { status: 0, headquarters_id: hqId } : { status: 0 },
      success: function (res) {
        var rows = (res.data && res.data.data) || [];
        that.setData({ list: rows, loading: false, empty: !rows.length });
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      },
    });
  },

  goDetail: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/inspector/appeal-detail?id=' + id });
  },

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});