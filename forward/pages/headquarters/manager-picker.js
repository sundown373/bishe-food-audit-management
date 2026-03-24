const app = getApp();

Page({
  data: {
    storeId: '',
    storeName: '',
    headquartersId: '',
    list: [],
    loading: true,
    empty: false,
  },

  onLoad(options) {
    var storeId = options.store_id || '';
    var headquartersId = options.headquarters_id || '';
    var storeName = options.store_name ? decodeURIComponent(options.store_name) : '';
    if (!storeId || !headquartersId) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ storeId: storeId, storeName: storeName, headquartersId: headquartersId });
    wx.setNavigationBarTitle({ title: storeName ? '指派店长：' + storeName : '选择店长' });
    this.loadList();
  },

  loadList() {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var headquartersId = this.data.headquartersId;
    this.setData({ loading: true });
    var that = this;
    wx.request({
      url: baseUrl + '/api/manager-applications/approved?headquarters_id=' + headquartersId,
      method: 'GET',
      success(res) {
        var raw = (res.data && res.data.data) || [];
        that.setData({ list: raw, loading: false, empty: raw.length === 0 });
      },
      fail() { that.setData({ loading: false }); },
    });
  },

  assign(e) {
    var managerId = e.currentTarget.dataset.managerId;
    var nickname = e.currentTarget.dataset.nickname || '';
    if (!managerId) return;
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var storeId = this.data.storeId;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    wx.showLoading({ title: '指派中...' });
    wx.request({
      url: baseUrl + '/api/stores/' + storeId,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: { user_id: userInfo.id, manager_id: parseInt(managerId, 10) },
      success(r) {
        wx.hideLoading();
        if (r.data && r.data.code === 200) {
          wx.showToast({ title: '已指派', icon: 'success' });
          setTimeout(function () { wx.navigateBack(); }, 500);
        } else {
          wx.showToast({ title: (r.data && r.data.message) || '指派失败', icon: 'none' });
        }
      },
      fail() {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
