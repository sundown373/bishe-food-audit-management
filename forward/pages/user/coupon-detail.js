var app = getApp();

Page({
  data: {
    couponId: null,
    coupon: null,
    loading: true,
    userInfo: null,
    qrImageUrl: '',
  },

  onLoad: function (options) {
    var id = options.id;
    var userInfo = wx.getStorageSync('userInfo');
    if (!id || !userInfo || !userInfo.id) {
      wx.showToast({ title: '参数错误或请先登录', icon: 'none' });
      return;
    }
    this.setData({ couponId: id, userInfo: userInfo });
    this.loadDetail();
  },

  loadDetail: function () {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    var userInfo = this.data.userInfo;
    wx.request({
      url: baseUrl + '/api/coupons/' + this.data.couponId,
      method: 'GET',
      data: { user_id: userInfo.id },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var c = res.data.data;
          c.valid_until_text = c.valid_until ? c.valid_until.slice(0, 10) : '—';
          that.setData({
            coupon: c,
            loading: false,
            qrImageUrl: buildQrImageUrl(c.code),
          });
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

  copyCode: function () {
    var code = this.data.coupon && this.data.coupon.code;
    if (!code) return;
    wx.setClipboardData({
      data: code,
      success: function () { wx.showToast({ title: '已复制激活码', icon: 'success' }); },
    });
  },
});

function buildQrImageUrl(code) {
  if (!code) return '';
  return 'https://api.qrserver.com/v1/create-qr-code/?size=360x360&data=' + encodeURIComponent(code);
}
