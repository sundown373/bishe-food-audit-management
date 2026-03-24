var app = getApp();

Page({
  data: {
    userInfo: null,
    keyword: '',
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

  onKeywordInput: function (e) {
    this.setData({ keyword: (e.detail && e.detail.value) || '' });
  },

  onSearch: function () {
    this.loadList();
  },

  loadList: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var kw = (this.data.keyword || '').trim();
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/users/inspectors',
      method: 'GET',
      data: kw ? { keyword: kw, headquarters_id: this.data.userInfo.id } : { headquarters_id: this.data.userInfo.id },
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
    wx.navigateTo({ url: '/pages/headquarters/inspector-detail?id=' + id });
  },

  goApply: function () {
    wx.navigateTo({ url: '/pages/headquarters/inspector-apply' });
  },
});
