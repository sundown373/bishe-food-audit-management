var app = getApp();

Page({
  data: {
    userInfo: null,
    task_submission_id: null,
    loading: true,
    detail: null,
  },

  onLoad: function (opts) {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    var subId = opts.task_submission_id;
    if (!subId) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({
      userInfo: u,
      task_submission_id: subId,
    });
    this.loadDetail();
  },

  loadDetail: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var u = this.data.userInfo;
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/tasks/submission-detail',
      method: 'GET',
      data: { task_submission_id: this.data.task_submission_id, user_id: u.id },
      success: function (res) {
        var d = res.data && res.data.data;
        if (!d) {
          that.setData({ loading: false });
          wx.showToast({ title: (res.data && res.data.message) || '加载失败', icon: 'none' });
          return;
        }
        // 图片完整 URL
        if (d.submission && d.submission.image_urls && d.submission.image_urls.length) {
          d.submission.image_urls = app.toFullImageUrls(d.submission.image_urls);
        }
        if (d.submission && d.submission.video_urls && d.submission.video_urls.length) {
          d.submission.video_urls = app.toFullImageUrls(d.submission.video_urls);
        }
        that.setData({ detail: d, loading: false });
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
    var imgs = (this.data.detail && this.data.detail.submission && this.data.detail.submission.image_urls) || [url];
    wx.previewImage({ current: url, urls: imgs });
  },

  goRectify: function () {
    var d = this.data.detail;
    if (!d || !d.submission || !d.submission.id) return;
    var taskId = d.task_id || '';
    wx.navigateTo({
      url: '/pages/manager/rectify-submit?task_submission_id=' + d.submission.id + (taskId ? ('&task_id=' + taskId) : ''),
    });
  },

  goAppeal: function () {
    var d = this.data.detail;
    if (!d || !d.submission || !d.store_id) return;
    wx.navigateTo({
      url: '/pages/manager/appeal-submit?task_submission_id=' + d.submission.id + '&store_id=' + d.store_id,
    });
  },
});

