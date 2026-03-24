var app = getApp();

Page({
  data: {
    userInfo: null,
    list: [],
    loading: true,
    empty: false,
    keyword: '',
    location: null,
  },

  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadLocationThenList();
  },

  onShow: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo: userInfo });
  },

  loadLocationThenList: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    // 1) 优先使用已保存的个人位置（users.last_latitude/last_longitude）
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        var d = res.data && res.data.data;
        var lat = d && d.last_latitude != null ? Number(d.last_latitude) : null;
        var lng = d && d.last_longitude != null ? Number(d.last_longitude) : null;
        if (lat != null && lng != null) {
          that.setData({ location: { latitude: lat, longitude: lng } }, function () { that.loadList(); });
          return;
        }
        // 2) 若未保存位置，则尝试读取实时定位（可能触发授权弹窗）
        that.fetchWxLocationAndLoad();
      },
      fail: function () {
        // 拉用户信息失败时也尝试实时定位
        that.fetchWxLocationAndLoad();
      },
    });
  },

  fetchWxLocationAndLoad: function () {
    var that = this;
    wx.getLocation({
      type: 'gcj02',
      success: function (res) {
        that.setData({ location: { latitude: res.latitude, longitude: res.longitude } }, function () { that.loadList(); });
      },
      fail: function () {
        that.setData({ loading: false, list: [], empty: true });
        wx.showModal({
          title: '需要位置信息',
          content: '未检测到已保存的位置，也无法获取实时定位。请先在个人资料中选择所在地，或在设置中开启定位权限。',
          confirmText: '去完善',
          cancelText: '取消',
          success: function (r) {
            if (r.confirm) {
              wx.navigateTo({ url: '/pages/user/profile-edit' });
            }
          },
        });
      },
    });
  },

  loadList: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    var loc = this.data.location;
    var keyword = (this.data.keyword || '').trim();
    if (!userInfo || !userInfo.id || !loc) {
      this.setData({ loading: false });
      return;
    }
    this.setData({ loading: true });
    var that = this;
    var data = {
      user_id: userInfo.id,
      latitude: loc.latitude,
      longitude: loc.longitude,
    };
    if (keyword) data.keyword = keyword;
    wx.request({
      url: baseUrl + '/api/stores/for-feedback',
      method: 'GET',
      data: data,
      success: function (res) {
        if (res.data && res.data.code === 200) {
          var raw = (res.data && res.data.data) || [];
          that.setData({ list: raw, loading: false, empty: raw.length === 0 });
        } else {
          that.setData({ loading: false, list: [], empty: true });
          wx.showToast({ title: (res.data && res.data.message) ? ('店铺获取失败：' + res.data.message) : '店铺获取失败', icon: 'none' });
        }
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '店铺获取失败：网络错误', icon: 'none' });
      },
    });
  },

  onSearchInput: function (e) {
    this.setData({ keyword: (e.detail && e.detail.value) || '' });
  },

  onSearchConfirm: function () {
    this.loadList();
  },

  goDetail: function (e) {
    var id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: '/pages/user/feedback-store-detail?id=' + id });
  },

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
