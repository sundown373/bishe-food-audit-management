var app = getApp();

var TYPE_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'assign', label: '指派' },
  { value: 'revoke', label: '撤销' },
  { value: 'feedback', label: '点评' },
  { value: 'rectify', label: '需整改' },
  { value: 'pass', label: '审核通过' },
  { value: 'appeal_result', label: '申诉结果' },
];

Page({
  data: {
    userInfo: null,
    typeIndex: 0,
    typeOptions: TYPE_OPTIONS,
    filterType: '',
    list: [],
    loading: true,
    empty: false,
  },

  onLoad: function () {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: u });
    this.loadList();
  },

  onShow: function () {
    if (this.data.userInfo && this.data.userInfo.id) this.loadList();
  },

  onTypeChange: function (e) {
    var idx = (e.detail && e.detail.value) != null ? parseInt(e.detail.value, 10) : 0;
    var typeOptions = this.data.typeOptions;
    var filterType = typeOptions[idx] ? typeOptions[idx].value : '';
    this.setData({ typeIndex: idx, filterType: filterType });
    this.loadList();
  },

  loadList: function () {
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var filterType = this.data.filterType || '';
    var url = baseUrl + '/api/manager-notifications?user_id=' + userInfo.id;
    if (filterType) url += '&type=' + encodeURIComponent(filterType);
    var that = this;
    this.setData({ loading: true });
    wx.request({
      url: url,
      method: 'GET',
      success: function (res) {
        var raw = (res.data && res.data.data) || [];
        var list = raw.map(function (item) {
          var t = item.created_at || '';
          if (t.length >= 16) item.created_at_display = t.substring(0, 10) + ' ' + t.substring(11, 16);
          else item.created_at_display = t;
          return item;
        });
        that.setData({ list: list, loading: false, empty: list.length === 0 });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  onItemTap: function (e) {
    var id = e.currentTarget.dataset.id;
    var type = e.currentTarget.dataset.type || '';
    var subId = e.currentTarget.dataset.submissionId;
    var storeId = e.currentTarget.dataset.storeId;
    if (!id) return;
    var q = 'id=' + id;
    if (storeId) q += '&store_id=' + storeId;
    if (subId) q += '&task_submission_id=' + subId;
    wx.navigateTo({ url: '/pages/manager/message-detail?' + q });
  },

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
