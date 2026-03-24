var app = getApp();

Page({
  data: {
    userInfo: null,
    id: null,
    detail: null,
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
    this.setData({ id: id, userInfo: u });
    this.loadDetail();
  },

  loadDetail: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/appeals/' + this.data.id,
      method: 'GET',
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          that.setData({ detail: res.data.data, loading: false });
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

  // 总部二次判决：取消整改
  onCancelRectify: function () {
    // 撤销决策：对应后端 cancel_rectify，表示店铺无需整改
    this._confirmHqDecision('cancel_rectify');
  },

  // 总部二次判决：维持整改
  onUpholdRectify: function () {
    // 驳回申诉：对应后端 uphold_rectify，维持原整改要求
    this._confirmHqDecision('uphold_rectify');
  },

  _confirmHqDecision: function (decision) {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var u = this.data.userInfo;
    if (!u || !u.id) return;
    wx.showModal({
      title: decision === 'cancel_rectify' ? '确认撤销决策？' : '确认驳回申诉？',
      content: decision === 'cancel_rectify'
        ? '将撤销本次整改决定，店铺视为无过错。'
        : '将驳回本次申诉，店铺仍需按原标准整改。',
      success: function (res) {
        if (!res.confirm) return;
        that.setData({ submitting: true });
        wx.request({
          url: baseUrl + '/api/appeals/' + that.data.id + '/hq-confirm',
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: {
            hq_user_id: u.id,
            decision: decision,
          },
          success: function (r) {
            that.setData({ submitting: false });
            if (r.data && r.data.code === 200) {
              wx.showToast({ title: '提交成功', icon: 'success' });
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

