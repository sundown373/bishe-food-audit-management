var app = getApp();

Page({
  data: {
    userInfo: null,
    inspector: null,
    loading: true,
    submitting: false,
  },

  onLoad: function (opts) {
    var id = opts.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id || u.role_type !== 1) {
      wx.showToast({ title: '请使用总部账号登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: u, inspectorId: id });
    this.loadDetail();
  },

  loadDetail: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: this.data.inspectorId },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          that.setData({ inspector: res.data.data, loading: false });
        } else {
          that.setData({ loading: false });
          wx.showToast({ title: (res.data && res.data.message) || '加载失败', icon: 'none' });
        }
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  onDelete: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.showModal({
      title: '删除第三方账号',
      content: '确认删除该第三方质检账号吗？历史申诉记录仍会保留。',
      success: function (res) {
        if (!res.confirm) return;
        that.setData({ submitting: true });
        wx.request({
          url: baseUrl + '/api/users/inspectors/' + that.data.inspectorId,
          method: 'DELETE',
          success: function (r) {
            that.setData({ submitting: false });
            if (r.data && r.data.code === 200) {
              wx.showToast({ title: '已删除', icon: 'success' });
              setTimeout(function () { wx.navigateBack(); }, 1500);
            } else {
              wx.showToast({ title: (r.data && r.data.message) || '操作失败', icon: 'none' });
            }
          },
          fail: function () {
            that.setData({ submitting: false });
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      },
    });
  },
});

