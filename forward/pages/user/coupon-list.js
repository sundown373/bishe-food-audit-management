const app = getApp();

Page({
  data: {
    userInfo: null,
    list: [],
    displayList: [],
    loading: true,
    empty: false,
    storeKeyword: '',
    statusIndex: 0,
    statusOptions: [
      { value: -1, label: '全部' },
      { value: 0, label: '有效' },
      { value: 1, label: '已使用' },
      { value: 2, label: '已过期' },
    ],
    amountIndex: 0,
    amountOptions: [
      { value: -1, label: '全部金额' },
      { value: 0, label: '50元以下' },
      { value: 1, label: '50-100元' },
      { value: 2, label: '100元以上' },
    ],
  },

  onLoad() {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadList();
  },

  onShow() {
    var userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo: userInfo });
    if (this.data.userInfo && this.data.userInfo.id) this.loadList();
  },

  loadList() {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    var that = this;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false, empty: true });
      return;
    }
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/coupons/my',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        var raw = (res.data && res.data.data) || [];
        raw = raw.map(function (item) {
          item.valid_until_text = item.valid_until ? item.valid_until.slice(0, 10) : '—';
          return item;
        });
        that.setData({ list: raw, loading: false }, function () { that.applyFilter(); });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  applyFilter() {
    var storeKeyword = (this.data.storeKeyword || '').trim().toLowerCase();
    var statusOpt = this.data.statusOptions[this.data.statusIndex] || { value: -1 };
    var statusVal = statusOpt.value;
    var amountOpt = this.data.amountOptions[this.data.amountIndex] || { value: -1 };
    var amountVal = amountOpt.value;
    var list = this.data.list || [];
    list = list.filter(function (item) {
      if (statusVal !== -1 && item.status !== statusVal) return false;
      if (storeKeyword && !(item.store_name || '').toLowerCase().includes(storeKeyword)) return false;
      var amt = item.amount || 0;
      if (amountVal === 0 && amt >= 50) return false;
      if (amountVal === 1 && (amt < 50 || amt > 100)) return false;
      if (amountVal === 2 && amt <= 100) return false;
      return true;
    });
    this.setData({ displayList: list, empty: list.length === 0 });
  },

  onSearchInput: function (e) {
    this.setData({ storeKeyword: (e.detail && e.detail.value) || '' }, this.applyFilter);
  },

  onStatusChange: function (e) {
    var idx = e.detail && e.detail.value != null ? Number(e.detail.value) : 0;
    this.setData({ statusIndex: Math.min(idx, this.data.statusOptions.length - 1) }, this.applyFilter);
  },

  onAmountChange: function (e) {
    var idx = e.detail && e.detail.value != null ? Number(e.detail.value) : 0;
    this.setData({ amountIndex: Math.min(idx, this.data.amountOptions.length - 1) }, this.applyFilter);
  },

  goDetail: function (e) {
    var id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: '/pages/user/coupon-detail?id=' + id });
  },

  onPullDownRefresh: function () {
    this.loadList();
    wx.stopPullDownRefresh();
  },

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
