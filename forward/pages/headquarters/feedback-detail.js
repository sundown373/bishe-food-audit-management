var app = getApp();

Page({
  data: {
    id: null,
    loading: true,
    feedback: null,
    imageUrls: [],
    hasVideo: false,
    videoUrl: '',
    createdText: '',
  },

  onLoad: function (opts) {
    var id = opts.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ id: id });
    this.loadDetail(id);
  },

  loadDetail: function (id) {
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    wx.request({
      url: baseUrl + '/api/feedbacks/' + id,
      method: 'GET',
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var f = res.data.data;
          var imgs = Array.isArray(f.image_urls) ? app.toFullImageUrls(f.image_urls) : [];
          var videoUrl = f.video_url ? app.toFullImageUrl(f.video_url) : '';
          f.user_avatar_url = app.toFullImageUrl(f.user_avatar_url);
          that.setData({
            feedback: f,
            imageUrls: imgs,
            hasVideo: !!videoUrl,
            videoUrl: videoUrl,
            createdText: f.created_at ? f.created_at.slice(0, 16).replace('T', ' ') : '',
            loading: false,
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

  previewImage: function (e) {
    var url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.previewImage({ current: url, urls: this.data.imageUrls || [url] });
  },
});

