const app = getApp();

var STATUS_LABELS = ['未开业/关闭', '营业', '停业整改', '营业整改'];

Page({
  data: {
    managerId: '',
    managerNickname: '',
    headquartersId: '',
    list: [],
    loading: true,
    empty: false,
  },

  onLoad: function (options) {
    var managerId = options.manager_id || '';
    var managerNickname = options.manager_nickname ? decodeURIComponent(options.manager_nickname) : '';
    var userInfo = wx.getStorageSync('userInfo');
    var headquartersId = options.headquarters_id || (userInfo && userInfo.id) || '';
    if (!managerId) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    if (!headquartersId) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    this.setData({ managerId: managerId, managerNickname: managerNickname, headquartersId: headquartersId });
    wx.setNavigationBarTitle({ title: managerNickname ? '指派店铺：' + managerNickname : '选择店铺' });
    this.loadList();
  },

  loadList: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var headquartersId = this.data.headquartersId;
    this.setData({ loading: true });
    var that = this;
    wx.request({
      url: baseUrl + '/api/stores?headquarters_id=' + headquartersId,
      method: 'GET',
      success: function (res) {
        var raw = (res.data && res.data.data) || [];
        var list = raw.map(function (s) {
          var o = {};
          for (var k in s) o[k] = s[k];
          o.statusLabel = STATUS_LABELS[s.status] || '未开业';
          return o;
        });
        that.setData({ list: list, loading: false, empty: list.length === 0 });
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  assign: function (e) {
    var storeId = e.currentTarget.dataset.storeId;
    if (!storeId) return;
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var managerId = this.data.managerId;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    wx.showLoading({ title: '指派中...' });
    wx.request({
      url: baseUrl + '/api/stores/' + storeId,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: { user_id: userInfo.id, manager_id: parseInt(managerId, 10) },
      success: function (r) {
        wx.hideLoading();
        if (r.data && r.data.code === 200) {
          wx.showToast({ title: '已指派', icon: 'success' });
          setTimeout(function () { wx.navigateBack(); }, 500);
        } else {
          wx.showToast({ title: (r.data && r.data.message) || '指派失败', icon: 'none' });
        }
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
