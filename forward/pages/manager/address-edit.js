var app = getApp();
Page({
  data: { userInfo: null, address: '', latitude: null, longitude: null, hasLocation: false },
  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadData();
  },
  loadData: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var uid = this.data.userInfo.id;
    var that = this;
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: uid },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var d = res.data.data;
          var lat = d.last_latitude != null ? Number(d.last_latitude) : null;
          var lng = d.last_longitude != null ? Number(d.last_longitude) : null;
          that.setData({ address: d.address || '', latitude: lat, longitude: lng, hasLocation: lat != null && lng != null });
        }
      },
    });
  },
  onAddressInput: function (e) { this.setData({ address: (e.detail && e.detail.value) || '' }); },
  chooseLocation: function () {
    var that = this;
    wx.chooseLocation({
      success: function (res) {
        that.setData({ address: res.address || '', latitude: res.latitude, longitude: res.longitude, hasLocation: true });
      },
      fail: function (err) {
        if (err.errMsg && err.errMsg.indexOf('cancel') === -1) wx.showToast({ title: '选择位置失败', icon: 'none' });
      },
    });
  },
  save: function () {
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) { wx.showToast({ title: '请先登录', icon: 'none' }); return; }
    var address = (this.data.address || '').trim();
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var payload = { user_id: userInfo.id, address: address || null, last_latitude: this.data.latitude != null ? this.data.latitude : null, last_longitude: this.data.longitude != null ? this.data.longitude : null };
    wx.showLoading({ title: '保存中...' });
    var that = this;
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: function (res) {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.setStorageSync('userInfo', Object.assign({}, userInfo, { address: address }));
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(function () { wx.navigateBack(); }, 500);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '保存失败', icon: 'none' });
        }
      },
      fail: function () { wx.hideLoading(); wx.showToast({ title: '网络错误', icon: 'none' }); },
    });
  },
});
