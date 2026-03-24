var app = getApp();

var STATUS_LABELS = ['未开业', '营业', '停业', '停业整改', '营业整改'];

Page({
  data: {
    storeId: null,
    store: null,
    loading: true,
    imageUrls: [],
    statusLabel: '未开业',
    cuisineText: '',
    signatureDishesText: '',
    defaultImage: '/images/bg.png',
  },
  onLoad: function (options) {
    var id = options.id;
    if (!id) { wx.showToast({ title: '参数错误', icon: 'none' }); return; }
    this.setData({ storeId: id }); this.loadDetail(id);
  },
  loadDetail: function (id) {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    wx.request({
      url: baseUrl + '/api/stores/' + id, method: 'GET',
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var store = res.data.data;
          var imageUrls = (store.image_urls && store.image_urls.length) ? store.image_urls : [];
          var statusLabel = STATUS_LABELS[store.status] || STATUS_LABELS[0];
          var cuisineList = Array.isArray(store.cuisine) ? store.cuisine : (store.cuisine ? [String(store.cuisine)] : []);
          var cuisineText = cuisineList.length ? cuisineList.join('、') : '';
          var dishList = Array.isArray(store.signature_dishes) ? store.signature_dishes : [];
          var signatureDishesText = dishList.length ? dishList.join('、') : '';
          that.setData({
            store: store,
            loading: false,
            imageUrls: imageUrls,
            statusLabel: statusLabel,
            cuisineText: cuisineText,
            signatureDishesText: signatureDishesText,
          });
        } else {
          that.setData({ loading: false });
          wx.showToast({ title: '加载失败', icon: 'none' });
        }
      },
      fail: function () { that.setData({ loading: false }); wx.showToast({ title: '网络错误', icon: 'none' }); },
    });
  },
  goFeedback: function () {
    var store = this.data.store;
    if (!store || !store.id) return;
    wx.navigateTo({ url: '/pages/user/feedback-submit?store_id=' + store.id + '&store_name=' + encodeURIComponent(store.name || '') });
  },
});
