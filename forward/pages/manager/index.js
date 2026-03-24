const app = getApp();

Page({
  data: {
    userInfo: null,
    loading: true,
    storesCount: 0,
    hasJoinedHeadquarters: false,
    rectifyCount: 0,
    latestMessages: [],
    latestFeedbacks: [],
  },

  _avatarDisplayUrl(userInfo) {
    if (!userInfo || !userInfo.avatar_url) return userInfo;
    userInfo.avatarDisplayUrl = (userInfo.avatar_url.indexOf('http') === 0)
      ? userInfo.avatar_url
      : getApp().toFullImageUrl(userInfo.avatar_url);
    return userInfo;
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.reLaunch({ url: '/pages/index/index' }), 1500);
      return;
    }
    this.setData({ userInfo: this._avatarDisplayUrl(Object.assign({}, userInfo)) });
    this.refreshAll();
  },

  onShow() {
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo: this._avatarDisplayUrl(Object.assign({}, userInfo)) });
    this.refreshAll();
  },

  refreshAll() {
    this.loadStoresCount();
    this.loadMyHeadquarters();
    this.loadRectifyCount();
    this.loadLatestMessages();
    this.loadLatestFeedbacks();
  },

  loadMyHeadquarters() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    wx.request({
      url: baseUrl + '/api/manager-applications/my-headquarters',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: (res) => {
        const list = (res.data && res.data.data) || [];
        this.setData({ hasJoinedHeadquarters: list.length > 0 });
      },
    });
  },

  loadStoresCount() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    wx.request({
      url: baseUrl + '/api/stores',
      method: 'GET',
      data: { manager_id: userInfo.id },
      success: (res) => {
        const list = (res.data && res.data.data) || [];
        this.setData({ storesCount: list.length, loading: false });
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  loadRectifyCount() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    wx.request({
      url: baseUrl + '/api/tasks/rectify',
      method: 'GET',
      data: { manager_id: userInfo.id },
      success: (res) => {
        const list = (res.data && res.data.data) || [];
        this.setData({ rectifyCount: list.length });
      },
    });
  },

  loadLatestMessages() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    wx.request({
      url: baseUrl + '/api/manager-notifications',
      method: 'GET',
      data: { user_id: userInfo.id, limit: 5 },
      success: (res) => {
        const raw = (res.data && res.data.data) || [];
        const list = raw.map(function (item) {
          const t = item.created_at || '';
          if (t.length >= 16) {
            item.created_at_display = t.substring(0, 10) + ' ' + t.substring(11, 16);
          } else {
            item.created_at_display = t;
          }
          return item;
        });
        this.setData({ latestMessages: list });
      },
    });
  },

  loadLatestFeedbacks() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    wx.request({
      url: baseUrl + '/api/feedbacks/recent-for-manager',
      method: 'GET',
      data: { manager_id: userInfo.id, limit: 5 },
      success: (res) => {
        const rows = (res.data && res.data.data) || [];
        this.setData({ latestFeedbacks: rows });
      },
    });
  },

  onPullDownRefresh() {
    this.refreshAll();
    wx.stopPullDownRefresh();
  },

  goStores() {
    wx.redirectTo({ url: '/pages/manager/store' });
  },

  goMessage() {
    wx.redirectTo({ url: '/pages/manager/message' });
  },

  goStats() {
    wx.redirectTo({ url: '/pages/manager/stats' });
  },

  goVerify() {
    wx.redirectTo({ url: '/pages/manager/verify-coupon' });
  },

  goRectifyList() {
    wx.navigateTo({ url: '/pages/manager/rectify-list' });
  },

  goFeedbackDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/headquarters/feedback-detail?id=' + id });
  },

  goApplyHeadquarters() {
    if (this.data.hasJoinedHeadquarters) {
      wx.showToast({ title: '您已加入总部，无法重复申请', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/manager/apply-headquarters' });
  },

  goTab(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url });
  },

  onLogout() {
    wx.clearStorageSync();
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
