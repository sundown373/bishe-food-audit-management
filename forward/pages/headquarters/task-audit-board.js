const app = getApp();

Page({
  data: {
    list: [],
    loading: true,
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

  onShow() {
    if (this.data.userInfo) this.loadList();
  },

  onPullDownRefresh() {
    this.loadList();
    wx.stopPullDownRefresh();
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
      url: `${baseUrl}/api/tasks/audit-board`,
      method: 'GET',
      data: { headquarters_id: userInfo.id },
      success: (res) => {
        const raw = (res.data && res.data.data) || [];
        this.setData({ list: raw, loading: false });
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  goReviewList(e) {
    const id = e.currentTarget.dataset.id;
    if (id) {
      wx.navigateTo({
        url: `/pages/headquarters/submission-review-list?taskId=${id}`,
      });
    }
  },
});
