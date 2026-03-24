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
    if (!u || !u.id || u.role_type !== 1) {
      wx.showToast({ title: '请使用总部账号登录', icon: 'none' });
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
    // 先拉取所有待处理申诉（status=0）
    wx.request({
      url: baseUrl + '/api/appeals',
      method: 'GET',
      data: { status: 0, headquarters_id: this.data.userInfo.id },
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
    wx.navigateTo({ url: '/pages/headquarters/appeal-detail?id=' + id });
  },
});

