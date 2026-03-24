const app = getApp();

Page({
  data: {
    userInfo: null,
    loading: true,
    roleText: '',
    createdText: '',
    myHeadquarters: [],
  },

  _fixAvatarDisplay: function (userInfo) {
    if (!userInfo || !userInfo.avatar_url) return userInfo;
    userInfo.avatarDisplayUrl = (userInfo.avatar_url.indexOf('http') === 0)
      ? userInfo.avatar_url
      : app.toFullImageUrl(userInfo.avatar_url);
    return userInfo;
  },

  onLoad() {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: this._fixAvatarDisplay(userInfo) });
    this.loadUserInfo();
    this.loadMyHeadquarters();
  },

  onShow() {
    var userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo: this._fixAvatarDisplay(userInfo) });
    this.loadMyHeadquarters();
  },

  loadUserInfo() {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    var that = this;
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var d = res.data.data;
          var roleMap = { 1: '总部', 2: '用户', 3: '店长', 4: '第三方质检' };
          var roleText = roleMap[d.role_type] || '用户';
          var createdText = d.created_at ? that._formatDate(d.created_at) : '';
          var avatarUrl = d.avatar_url;
          var avatarDisplayUrl = avatarUrl && avatarUrl.indexOf('http') === 0 ? avatarUrl : app.toFullImageUrl(avatarUrl || '');
          wx.setStorageSync('userInfo', {
            id: d.id,
            role_type: d.role_type,
            nickname: d.nickname,
            phone: d.phone,
            avatar_url: d.avatar_url,
            address: d.address,
            rating: d.rating,
            status: d.status,
          });
          that.setData({
            userInfo: {
              id: d.id,
              role_type: d.role_type,
              nickname: d.nickname,
              phone: d.phone,
              avatar_url: d.avatar_url,
              avatarDisplayUrl: avatarDisplayUrl,
              address: d.address,
              rating: d.rating,
              status: d.status,
              created_at: d.created_at,
            },
            roleText: roleText,
            createdText: createdText,
            loading: false,
          });
        } else {
          that.setData({ loading: false });
        }
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  _formatDate: function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },

  onChooseAvatar: function (e) {
    var tempPath = e.detail && e.detail.avatarUrl;
    if (!tempPath) return;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    var that = this;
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
        var fullUrl = path.indexOf('http') === 0 ? path : (baseUrl.replace(/\/$/, '') + path);
        wx.request({
          url: baseUrl + '/api/users/info',
          method: 'PUT',
          header: { 'content-type': 'application/json' },
          data: { user_id: userInfo.id, avatar_url: path },
          success: function (r) {
            wx.hideLoading();
            if (r.data && r.data.code === 200) {
              var next = { avatar_url: path, avatarDisplayUrl: fullUrl };
              wx.setStorageSync('userInfo', Object.assign({}, wx.getStorageSync('userInfo') || {}, { avatar_url: path }));
              that.setData({ userInfo: Object.assign({}, that.data.userInfo, next) });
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

  goEdit: function (e) {
    var field = e.currentTarget.dataset.field;
    if (!field) return;
    if (field === 'address') {
      wx.navigateTo({ url: '/pages/manager/address-edit' });
    } else {
      wx.navigateTo({ url: '/pages/manager/profile-edit?field=' + field });
    }
  },

  loadMyHeadquarters: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    var that = this;
    wx.request({
      url: baseUrl + '/api/manager-applications/my-headquarters',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        var list = (res.data && res.data.data) || [];
        that.setData({ myHeadquarters: list });
      },
    });
  },

  goApplyHeadquarters: function () {
    wx.navigateTo({ url: '/pages/manager/apply-headquarters' });
  },

  quitHeadquarters: function (e) {
    var headquartersId = e.currentTarget.dataset.headquartersId;
    var name = e.currentTarget.dataset.name || '该总部';
    if (!headquartersId) return;
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    var that = this;
    wx.showModal({
      title: '退出总部',
      content: '确定退出“' + name + '”吗？将解绑您在该总部下的所有店铺，退出后可再次申请。',
      success: function (res) {
        if (!res.confirm) return;
        var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
        wx.showLoading({ title: '提交中...' });
        wx.request({
          url: baseUrl + '/api/manager-applications/quit',
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: { user_id: userInfo.id, headquarters_id: headquartersId },
          success: function (r) {
            wx.hideLoading();
            if (r.data && r.data.code === 200) {
              wx.showToast({ title: '已退出', icon: 'success' });
              that.loadMyHeadquarters();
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

  onLogout: function () {
    wx.clearStorageSync();
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
