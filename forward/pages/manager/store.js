const app = getApp();

Page({
  data: {
    userInfo: null,
    list: [],
    loading: true,
    empty: false,
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.reLaunch({ url: '/pages/index/index' }), 1500);
      return;
    }
    this.setData({ userInfo });
    this.loadList();
  },

  loadList() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/stores',
      method: 'GET',
      data: { manager_id: userInfo.id },
      success: (res) => {
        const list = (res.data && res.data.data) || [];
        this.setData({ list, loading: false, empty: list.length === 0 });
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  onPullDownRefresh() {
    this.loadList();
    wx.stopPullDownRefresh();
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: '/pages/headquarters/store-detail?id=' + id });
  },

  goTab(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url });
  },
});
