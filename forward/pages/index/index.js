// index.js - 登录页：使用真实 openid（wx.login → code → 后端 /openid → 登录）
Page({
  data: {},

  onLoad() {},

  onLogin() {
    wx.showLoading({ title: '登录中...' });
    this._getOpenidAndLogin();
  },

  onRegister() {
    wx.navigateTo({
      url: '/pages/register/register',
      fail: () => {
        wx.showToast({ title: '注册页开发中', icon: 'none' });
      },
    });
  },

  /** 微信登录：wx.login 取 code → 后端用 code 换 openid → 再调登录接口 */
  _getOpenidAndLogin() {
    const baseUrl = (getApp().globalData && getApp().globalData.baseUrl) || 'http://127.0.0.1:5000';

    wx.login({
      success: (loginRes) => {
        if (!loginRes.code) {
          wx.hideLoading();
          wx.showToast({ title: '获取登录态失败', icon: 'none' });
          return;
        }
        wx.request({
          url: `${baseUrl}/api/users/openid`,
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: { code: loginRes.code },
          success: (openidRes) => {
            if (openidRes.data && openidRes.data.code === 200 && openidRes.data.data && openidRes.data.data.openid) {
              this._doLogin(openidRes.data.data.openid);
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

  _doLogin(openid) {
    const baseUrl = (getApp().globalData && getApp().globalData.baseUrl) || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/users/login`,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { wechat_openid: openid },
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          const userInfo = res.data.data;
          wx.setStorageSync('userInfo', userInfo);
          wx.showToast({ title: '登录成功', icon: 'success' });
          // 总部用户跳转到总部工作台首页
          if (userInfo && userInfo.role_type === 1) {
            setTimeout(() => {
              wx.redirectTo({ url: '/pages/headquarters/index' });
            }, 800);
            return;
          }
          // 店长跳转到店长首页
          if (userInfo && userInfo.role_type === 3) {
            setTimeout(() => {
              wx.redirectTo({ url: '/pages/manager/index' });
            }, 800);
            return;
          }
          // 第三方质检跳转到第三方首页
          if (userInfo && userInfo.role_type === 4) {
            setTimeout(() => {
              wx.redirectTo({ url: '/pages/inspector/index' });
            }, 800);
            return;
          }
          // 用户/匿名众测员跳转到用户首页
          if (userInfo && userInfo.role_type === 2) {
            setTimeout(() => {
              wx.redirectTo({ url: '/pages/user/index' });
            }, 800);
          }
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '登录失败', icon: 'none' });
        }
      },
      fail: (err) => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误，请检查后端是否启动', icon: 'none' });
        console.error(err);
      },
    });
  },
});
