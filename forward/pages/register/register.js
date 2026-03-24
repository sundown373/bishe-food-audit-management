// register.js - 注册页：使用真实 openid（wx.login → code → 后端 /openid → 注册）
const ROLE_LIST = [
  { value: 1, name: '总部' },
  { value: 2, name: '用户/匿名众测员' },
  { value: 3, name: '店长' },
  { value: 4, name: '第三方质检' }
];

Page({
  data: {
    roleNames: ROLE_LIST,
    roleIndex: 1,
    role_type: 2,
    nickname: '',
    phone: '',
    avatarUrl: ''
  },

  onRoleChange(e) {
    const idx = parseInt(e.detail.value, 10);
    this.setData({
      roleIndex: idx,
      role_type: ROLE_LIST[idx].value
    });
  },

  onChooseAvatar(e) {
    this.setData({ avatarUrl: e.detail.avatarUrl });
  },

  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value.trim() });
  },

  onPhoneInput(e) {
    this.setData({ phone: e.detail.value.trim() });
  },

  onSubmit() {
    const { nickname, phone, role_type, avatarUrl } = this.data;

    if (!nickname) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '注册中...' });
    const baseUrl = (getApp().globalData && getApp().globalData.baseUrl) || 'http://127.0.0.1:5000';

    wx.login({
      success: (loginRes) => {
        if (!loginRes.code) {
          wx.hideLoading();
          wx.showToast({ title: '获取登录态失败', icon: 'none' });
          return;
        }
        wx.request({
          url: baseUrl + '/api/users/openid',
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: { code: loginRes.code },
          success: (openidRes) => {
            if (openidRes.data && openidRes.data.code === 200 && openidRes.data.data && openidRes.data.data.openid) {
              this._uploadAvatarThenRegister(baseUrl, openidRes.data.data.openid, { nickname, phone, role_type, avatarUrl });
            } else {
              wx.hideLoading();
              wx.showToast({ title: (openidRes.data && openidRes.data.message) || '获取 openid 失败', icon: 'none' });
            }
          },
          fail: (err) => {
            wx.hideLoading();
            wx.showToast({ title: '网络错误，请检查后端', icon: 'none' });
            console.error(err);
          },
        });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '微信登录失败', icon: 'none' });
      },
    });
  },

  _uploadAvatarThenRegister(baseUrl, wechat_openid, { nickname, phone, role_type, avatarUrl }) {
    const that = this;
    if (avatarUrl && (avatarUrl.indexOf('wxfile://') === 0 || avatarUrl.indexOf('http') !== 0)) {
      wx.uploadFile({
        url: baseUrl + '/api/users/upload-avatar',
        filePath: avatarUrl,
        name: 'file',
        success(res) {
          let data = {};
          try { data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data; } catch (e) {}
          const url = (data.data && data.data.avatar_url) ? data.data.avatar_url : undefined;
          if (!url && data.code !== 200) wx.showToast({ title: (data.message) || '头像上传失败', icon: 'none' });
          that._doRegister(baseUrl, wechat_openid, { nickname, phone, role_type, avatarUrl: url });
        },
        fail() {
          wx.showToast({ title: '头像上传失败，将不设置头像', icon: 'none' });
          that._doRegister(baseUrl, wechat_openid, { nickname, phone, role_type, avatarUrl: undefined });
        }
      });
    } else {
      that._doRegister(baseUrl, wechat_openid, { nickname, phone, role_type, avatarUrl: avatarUrl || undefined });
    }
  },

  _doRegister(baseUrl, wechat_openid, { nickname, phone, role_type, avatarUrl }) {
    wx.request({
      url: baseUrl + '/api/users/register',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: {
        wechat_openid: wechat_openid,
        role_type: role_type,
        nickname: nickname,
        phone: phone || undefined,
        avatar_url: avatarUrl || undefined
      },
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          if (res.data.message === '用户已存在') {
            wx.showToast({ title: '已注册，可直接登录', icon: 'none' });
            setTimeout(() => wx.navigateBack(), 1500);
            return;
          }
          const userData = res.data.data || {};
          wx.setStorageSync('userInfo', userData);
          wx.showToast({ title: '注册成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 1500);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '注册失败', icon: 'none' });
        }
      },
      fail: (err) => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误，请检查后端', icon: 'none' });
        console.error(err);
      },
    });
  },
});
