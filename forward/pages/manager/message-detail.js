var app = getApp();

Page({
  data: {
    userInfo: null,
    id: null,
    store_id: null,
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
    var id = opts.id || opts.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({
      userInfo: u,
      id: id,
      store_id: opts.store_id || null,
      task_submission_id: opts.task_submission_id || null,
    });
    this.loadDetail();
  },

  loadDetail: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var userInfo = this.data.userInfo;
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/manager-notifications/' + this.data.id + '?user_id=' + userInfo.id,
      method: 'GET',
      success: function (res) {
        var d = res.data && res.data.data;
        if (!d) {
          that.setData({ loading: false });
          wx.showToast({ title: (res.data && res.data.message) || '加载失败', icon: 'none' });
          return;
        }
        var created = d.created_at || '';
        if (created.length >= 16) d.created_at_display = created.substring(0, 10) + ' ' + created.substring(11, 16);
        else d.created_at_display = created;
        var sub = d.submission_detail && d.submission_detail.submission;
        if (sub) {
          if (sub.image_urls && sub.image_urls.length)
            sub.image_urls = app.toFullImageUrls(sub.image_urls);
          if (sub.reviews && sub.reviews.length) {
            var hq = sub.reviews.find(function (r) { return r.type === 2; });
            if (hq) {
              d.hqReview = hq;
              d.hqReviewStatusText = hq.review_status === 1 ? '已通过' : (hq.review_status === 2 ? '需整改' : (hq.review_status === 3 ? '已驳回' : '待审核'));
              if (hq.review_status === 2 && d.store_status_text) {
                d.rectifyTypeText = d.store_status_text;
              }
            }
          }
        }
        that.setData({ detail: d, loading: false });
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  goRectify: function () {
    var d = this.data.detail;
    if (!d || !d.task_submission_id) return;
    var taskId = (d.submission_detail && d.submission_detail.submission && d.submission_detail.submission.task_id) ? d.submission_detail.submission.task_id : '';
    wx.navigateTo({
      url: '/pages/manager/rectify-submit?task_submission_id=' + d.task_submission_id + '&task_id=' + taskId,
    });
  },

  goAppeal: function () {
    var d = this.data.detail;
    if (!d || !d.task_submission_id || !d.store_id) return;
    wx.navigateTo({
      url: '/pages/manager/appeal-submit?task_submission_id=' + d.task_submission_id + '&store_id=' + d.store_id,
    });
  },
});
