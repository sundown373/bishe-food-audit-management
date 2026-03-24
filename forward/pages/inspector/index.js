var app = getApp();

Page({
  data: {
    userInfo: null,
    keyword: '',
    list: [],
    loading: false,
    joinedHeadquarters: [],
    hasJoined: false,
  },

  onShow: function () {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id || u.role_type !== 4) {
      wx.showToast({ title: '请使用第三方质检账号登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: u });
    this.loadMyHeadquarters();
  },

  onKeywordInput: function (e) {
    this.setData({ keyword: (e.detail && e.detail.value) || '' });
  },

  searchHeadquarters: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var keyword = (this.data.keyword || '').trim();
    var that = this;
    this.setData({ loading: true });
    var url = baseUrl + '/api/users/headquarters-search';
    if (keyword) url += '?keyword=' + encodeURIComponent(keyword);
    wx.request({
      url: url,
      method: 'GET',
      success: function (res) {
        var rows = (res.data && res.data.data) || [];
        that.setData({ list: rows, loading: false });
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '搜索失败', icon: 'none' });
      },
    });
  },

  loadMyHeadquarters: function () {
    var u = this.data.userInfo;
    if (!u || !u.id) return;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    wx.request({
      url: baseUrl + '/api/manager-applications/my-headquarters',
      method: 'GET',
      data: { user_id: u.id },
      success: function (res) {
        var rows = (res.data && res.data.data) || [];
        that.setData({ joinedHeadquarters: rows, hasJoined: rows && rows.length > 0 });
        if (rows && rows.length > 0) {
          wx.setStorageSync('inspectorHqId', rows[0].headquarters_id);
        } else {
          wx.removeStorageSync('inspectorHqId');
        }
      },
    });
  },

  applyJoin: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    var u = this.data.userInfo;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.showLoading({ title: '提交中...' });
    wx.request({
      url: baseUrl + '/api/manager-applications',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { user_id: u.id, headquarters_id: id },
      success: function (res) {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '申请已提交', icon: 'success' });
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '提交失败', icon: 'none' });
        }
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  quitHeadquarters: function (e) {
    var hqId = e.currentTarget.dataset.id;
    if (!hqId) return;
    var u = this.data.userInfo;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.showModal({
      title: '确认退出总部？',
      content: '退出后，该总部下的复查任务将不再指派给您。',
      success: function (res) {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中...' });
        wx.request({
          url: baseUrl + '/api/manager-applications/quit',
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: { user_id: u.id, headquarters_id: hqId },
          success: function (r) {
            wx.hideLoading();
            if (r.data && r.data.code === 200) {
              wx.showToast({ title: '已退出总部', icon: 'success' });
            } else {
              wx.showToast({ title: (r.data && r.data.message) || '操作失败', icon: 'none' });
            }
          },
          fail: function () {
            wx.hideLoading();
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      },
    });
  },

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
