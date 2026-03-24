var app = getApp();
var TABS = [{ value: 0, label: '待审批' }, { value: 1, label: '已通过' }, { value: 2, label: '已拒绝' }];
var STATUS_LABELS = ['待审批', '已通过', '已拒绝'];

Page({
  data: { tabs: TABS, tabIndex: 0, list: [], loading: true, empty: false },

  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id || userInfo.role_type !== 1) {
      wx.showToast({ title: '请使用总部账号登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadList();
  },

  onTabChange: function (e) {
    var idx = e.currentTarget.dataset.index;
    this.setData({ tabIndex: idx });
    this.loadList();
  },

  loadList: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) { this.setData({ loading: false }); return; }
    this.setData({ loading: true });
    var status = TABS[this.data.tabIndex].value;
    var url = baseUrl + '/api/manager-applications?headquarters_id=' + userInfo.id + '&status=' + status;
    var that = this;
    wx.request({
      url: url,
      method: 'GET',
      success: function (res) {
        var raw = (res.data && res.data.data) || [];
        // 只保留申请人为第三方质检(role_type=4)的记录
        var filtered = raw.filter(function (a) { return a.applicant_role_type === 4; });
        var list = filtered.map(function (a) {
          return {
            id: a.id,
            user_id: a.user_id,
            status: a.status,
            remark: a.remark,
            applicant_nickname: a.applicant_nickname,
            applicant_phone: a.applicant_phone,
            statusLabel: STATUS_LABELS[a.status] != null ? STATUS_LABELS[a.status] : '待审批',
            createdText: a.created_at ? formatDate(a.created_at) : '',
          };
        });
        that.setData({ list: list, loading: false, empty: list.length === 0 });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  approve: function (e) { var id = e.currentTarget.dataset.id; if (id) this._review(id, 1); },

  reject: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    var that = this;
    wx.showModal({
      title: '拒绝申请',
      content: '确定拒绝该第三方申请吗？',
      success: function (res) { if (res.confirm) that._review(id, 2); },
    });
  },

  _review: function (appId, status) {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    wx.showLoading({ title: status === 1 ? '通过中...' : '拒绝中...' });
    var that = this;
    wx.request({
      url: baseUrl + '/api/manager-applications/' + appId,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: { status: status, reviewer_id: userInfo.id },
      success: function (res) {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: status === 1 ? '已通过' : '已拒绝', icon: 'success' });
          that.loadList();
        } else wx.showToast({ title: (res.data && res.data.message) || '操作失败', icon: 'none' });
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  onPullDownRefresh: function () { this.loadList(); wx.stopPullDownRefresh(); },

  goBack: function () { wx.navigateBack(); },
});

function formatDate(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0') +
    ' ' +
    String(d.getHours()).padStart(2, '0') +
    ':' +
    String(d.getMinutes()).padStart(2, '0')
  );
}

