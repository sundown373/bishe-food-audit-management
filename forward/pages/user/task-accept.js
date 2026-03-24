const app = getApp();

Page({
  data: {
    userInfo: null,
    list: [],
    displayList: [],
    loading: true,
    empty: false,
    searchText: '',
    statusOptions: [
      { value: -1, label: '全部状态' },
      { value: 0, label: '待接单' },
      { value: 1, label: '进行中' },
      { value: 2, label: '已完成' },
      { value: 3, label: '已取消' },
    ],
    statusIndex: 0,
    showAdvanced: false,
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
  },

  loadList() {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false, empty: true });
      return;
    }
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/tasks/recommend',
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        var raw = (res.data && res.data.data) || [];
        that.setData({ list: raw, loading: false }, function () {
          that.applyFilter();
        });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  applyFilter() {
    var text = (this.data.searchText || '').trim();
    var statusOpt = this.data.statusOptions[this.data.statusIndex] || { value: -1 };
    var statusVal = statusOpt.value;
    var list = this.data.list || [];
    var out = list.filter(function (item) {
      var okStatus = statusVal === -1 || item.status === statusVal;
      if (!okStatus) return false;
      if (!text) return true;
      var t = (item.title || '') + (item.store_name || '');
      return t.indexOf(text) !== -1;
    });
    this.setData({ displayList: out, empty: out.length === 0 });
  },

  onSearchInput(e) {
    this.setData({ searchText: (e.detail && e.detail.value) || '' }, this.applyFilter);
  },

  onStatusChange(e) {
    var idx = (e.detail && e.detail.value) != null ? Number(e.detail.value) : 0;
    if (isNaN(idx) || idx < 0 || idx >= this.data.statusOptions.length) idx = 0;
    this.setData({ statusIndex: idx }, this.applyFilter);
  },

  clearSearch() {
    this.setData({ searchText: '' }, this.applyFilter);
  },

  toggleAdvanced() {
    this.setData({ showAdvanced: !this.data.showAdvanced });
  },

  onPullDownRefresh() {
    this.loadList();
    wx.stopPullDownRefresh();
  },

  goDetail(e) {
    var id = e.currentTarget.dataset.id;
    if (id) {
      wx.navigateTo({ url: '/pages/user/task-detail?id=' + id + '&from=accept' });
    }
  },
});

