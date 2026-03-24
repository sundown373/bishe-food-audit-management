const app = getApp();

Page({
  data: {
    keyword: '',
    list: [],
    loading: false,
    searched: false,
  },

  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.checkAlreadyJoined();
  },

  onShow: function () {
    this.checkAlreadyJoined();
  },

  checkAlreadyJoined: function () {
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    wx.request({
      url: baseUrl + '/api/manager-applications/my-headquarters',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        var list = (res.data && res.data.data) || [];
        if (list.length > 0) {
          wx.showToast({ title: '您已加入总部，无法重复申请', icon: 'none' });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      },
    });
  },

  onKeywordInput: function (e) {
    this.setData({ keyword: (e.detail && e.detail.value) || '' });
  },

  onSearch: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var keyword = (this.data.keyword || '').trim();
    this.setData({ loading: true, searched: true });
    var that = this;
    var url = baseUrl + '/api/users/headquarters-search';
    if (keyword) url += '?keyword=' + encodeURIComponent(keyword);
    else url += '?keyword=';
    wx.request({
      url: url,
      method: 'GET',
      success: function (res) {
        var list = (res.data && res.data.data) || [];
        that.setData({ list: list, loading: false });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  apply: function (e) {
    var id = e.currentTarget.dataset.id;
    var name = e.currentTarget.dataset.name || '';
    if (!id) return;
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    var that = this;
    wx.showLoading({ title: '提交中...' });
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/manager-applications',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { user_id: userInfo.id, headquarters_id: id },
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
});
