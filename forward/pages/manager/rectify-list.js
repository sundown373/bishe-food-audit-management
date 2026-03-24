var app = getApp();

Page({
  data: {
    userInfo: null,
    loading: true,
    list: [],
    empty: false,
  },

  onLoad: function () {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: u });
    this.loadList();
  },

  onShow: function () {
    if (this.data.userInfo && this.data.userInfo.id) {
      this.loadList();
    }
  },

  loadList: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var u = this.data.userInfo;
    if (!u || !u.id) {
      this.setData({ loading: false, empty: true, list: [] });
      return;
    }
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/tasks/rectify',
      method: 'GET',
      data: { manager_id: u.id },
      success: function (res) {
        var rows = (res.data && res.data.data) || [];
        that.setData({ list: rows, loading: false, empty: rows.length === 0 });
      },
      fail: function () {
        that.setData({ loading: false, empty: true });
        wx.showToast({ title: '加载失败', icon: 'none' });
      },
    });
  },

  goDetail: function (e) {
    var subId = e.currentTarget.dataset.submissionId;
    if (!subId) return;
    wx.navigateTo({ url: '/pages/manager/rectify-detail?task_submission_id=' + subId });
  },
});

