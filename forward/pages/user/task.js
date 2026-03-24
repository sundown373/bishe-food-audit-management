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
      { value: -1, label: '全部阶段' },
      { value: 1, label: '已接单' },
      { value: 2, label: '待审核' },
      { value: 3, label: '需整改' },
      { value: 4, label: '整改待确认' },
      { value: 5, label: '申诉中' },
      { value: 6, label: '已结束' },
    ],
    statusIndex: 0,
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
    var that = this;
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false, empty: true });
      return;
    }
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/tasks/my-tasks',
      method: 'GET',
      data: { user_id: userInfo.id, type: 'accepted' },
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
      var okStatus = statusVal === -1 || item.stage === statusVal;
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

  goAcceptPage() {
    wx.navigateTo({ url: '/pages/user/task-accept' });
  },

  goDetail(e) {
    var id = e.currentTarget.dataset.id;
    var accId = e.currentTarget.dataset.taskAcceptanceId;
    var subStatus = e.currentTarget.dataset.submissionStatus;
    if (id) {
      var url = '/pages/user/task-detail?id=' + id + '&from=my';
      if (accId) url += '&task_acceptance_id=' + accId;
      if (subStatus !== undefined && subStatus !== null && subStatus !== '') {
        url += '&submission_status=' + subStatus;
      }
      wx.navigateTo({ url: url });
    }
  },

  onPullDownRefresh() {
    this.loadList();
    wx.stopPullDownRefresh();
  },

  goTab(e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
