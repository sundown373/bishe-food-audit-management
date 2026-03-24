var app = getApp();

Page({
  data: {
    userInfo: null,
    loading: true,
  },

  onShow: function () {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id || u.role_type !== 4) {
      wx.showToast({ title: '请使用第三方质检账号登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: u });
    this.loadUserInfo();
  },

  loadUserInfo: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var u = this.data.userInfo;
    if (!u || !u.id) { this.setData({ loading: false }); return; }
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: u.id },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var d = res.data.data;
          that.setData({
            userInfo: {
              id: d.id,
              role_type: d.role_type,
              nickname: d.nickname,
              phone: d.phone,
              avatar_url: d.avatar_url,
              address: d.address,
              created_at: d.created_at,
            },
            loading: false,
          });
          wx.setStorageSync('userInfo', that.data.userInfo);
        } else {
          that.setData({ loading: false });
        }
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      },
    });
  },

  onNicknameInput: function (e) {
    this.setData({ 'userInfo.nickname': (e.detail && e.detail.value) || '' });
  },

  onPhoneInput: function (e) {
    this.setData({ 'userInfo.phone': (e.detail && e.detail.value) || '' });
  },

  onAddressInput: function (e) {
    this.setData({ 'userInfo.address': (e.detail && e.detail.value) || '' });
  },

  chooseLocation: function () {
    var that = this;
    wx.chooseLocation({
      success: function (res) {
        that.setData({
          'userInfo.address': res.address || that.data.userInfo.address || '',
        });
      },
      fail: function (err) {
        if (!err || !err.errMsg || err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择位置失败', icon: 'none' });
        }
      },
    });
  },

  onChooseAvatar: function (e) {
    var tempPath = e.detail && e.detail.avatarUrl;
    if (!tempPath) return;
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var u = this.data.userInfo;
    if (!u || !u.id) return;
    wx.showLoading({ title: '上传中...' });
    wx.uploadFile({
      url: baseUrl + '/api/users/upload-avatar',
      filePath: tempPath,
      name: 'file',
      success: function (res) {
        var data;
        try { data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data; } catch (err) { data = {}; }
        if (!data || data.code !== 200 || !data.data || !data.data.avatar_url) {
          wx.hideLoading();
          wx.showToast({ title: (data && data.message) || '上传失败', icon: 'none' });
          return;
        }
        var path = data.data.avatar_url;
        wx.request({
          url: baseUrl + '/api/users/info',
          method: 'PUT',
          header: { 'content-type': 'application/json' },
          data: { user_id: u.id, avatar_url: path },
          success: function (r) {
            wx.hideLoading();
            if (r.data && r.data.code === 200) {
              that.setData({ 'userInfo.avatar_url': path });
              wx.setStorageSync('userInfo', that.data.userInfo);
              wx.showToast({ title: '头像已更新', icon: 'success' });
            } else {
              wx.showToast({ title: (r.data && r.data.message) || '保存失败', icon: 'none' });
            }
          },
          fail: function () {
            wx.hideLoading();
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '上传失败', icon: 'none' });
      },
    });
  },

  onSubmit: function () {
    var that = this;
    var u = this.data.userInfo;
    if (!u || !u.id) return;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: {
        user_id: u.id,
        nickname: u.nickname,
        phone: u.phone,
        address: u.address,
      },
      success: function (res) {
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '已保存', icon: 'success' });
          wx.setStorageSync('userInfo', that.data.userInfo);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '保存失败', icon: 'none' });
        }
      },
      fail: function () {
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  goTab: function (e) {
    var tab = e.currentTarget.dataset.tab;
    if (tab === 'hq') {
      wx.redirectTo({ url: '/pages/inspector/index' });
    } else if (tab === 'appeal') {
      wx.redirectTo({ url: '/pages/inspector/appeal-list' });
    } else if (tab === 'me') {
      // 当前页
    }
  },
});
