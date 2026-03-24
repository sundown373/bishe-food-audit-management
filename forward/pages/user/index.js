const app = getApp();

Page({
  data: {
    userInfo: null,
    loading: true,
    couponsCount: 0,
    myTasksCount: 0,
    currentTasks: [],
    recentFeedbacks: [],
  },

  onLoad() {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadDashboard();
  },

  onShow() {
    var userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo: userInfo });
    if (this.data.userInfo && this.data.userInfo.id) this.loadDashboard();
  },

  loadDashboard() {
    var that = this;
    var userInfo = this.data.userInfo;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    this.setData({ loading: true });
    Promise.all([
      requestAsync({
        url: baseUrl + '/api/coupons/my',
        method: 'GET',
        data: { user_id: userInfo.id },
      }),
      requestAsync({
        url: baseUrl + '/api/tasks/my-tasks',
        method: 'GET',
        data: { user_id: userInfo.id, type: 'accepted' },
      }),
      requestAsync({
        url: baseUrl + '/api/feedbacks/recent-for-user',
        method: 'GET',
        data: { user_id: userInfo.id, limit: 3 },
      }),
    ]).then(function (results) {
      var couponRows = (((results[0] || {}).data || {}).data) || [];
      var taskRows = (((results[1] || {}).data || {}).data) || [];
      var feedbackRows = (((results[2] || {}).data || {}).data) || [];

      var currentTasks = taskRows.filter(function (t) {
        // 未完成：排除任务已完成/已取消，且个人阶段不是“已结束”
        return t && t.status !== 2 && t.status !== 3 && t.stage !== 6;
      }).map(function (t) {
        return {
          id: t.id,
          title: t.title,
          stage_name: t.stage_name || '已接单',
          task_acceptance_id: t.task_acceptance_id,
          submission_status: t.submission_status,
          created_text: t.created_at ? formatDateTime(t.created_at) : '—',
        };
      });

      var recentFeedbacks = feedbackRows.map(function (f) {
        return {
          id: f.id,
          store_id: f.store_id,
          store_name: f.store_name || '店铺',
          store_address: f.store_address || '—',
          content: f.content || '',
          rating: f.rating,
        };
      });

      that.setData({
        loading: false,
        couponsCount: couponRows.length,
        myTasksCount: taskRows.length,
        currentTasks: currentTasks,
        recentFeedbacks: recentFeedbacks,
      });
    }).catch(function () {
      that.setData({ loading: false });
      wx.showToast({ title: '首页加载失败', icon: 'none' });
    });
  },

  goCoupon() {
    wx.navigateTo({ url: '/pages/user/coupon-list' });
  },

  goTask() {
    wx.redirectTo({ url: '/pages/user/task' });
  },

  goFeedback() {
    wx.redirectTo({ url: '/pages/user/feedback' });
  },

  goProfile() {
    wx.redirectTo({ url: '/pages/user/profile' });
  },

  goTaskDetail(e) {
    var id = e.currentTarget.dataset.id;
    var accId = e.currentTarget.dataset.taskAcceptanceId;
    var subStatus = e.currentTarget.dataset.submissionStatus;
    if (!id) return;
    var url = '/pages/user/task-detail?id=' + id + '&from=my';
    if (accId) url += '&task_acceptance_id=' + accId;
    if (subStatus !== undefined && subStatus !== null && subStatus !== '') {
      url += '&submission_status=' + subStatus;
    }
    wx.navigateTo({ url: url });
  },

  goFeedbackDetail(e) {
    var id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: '/pages/headquarters/feedback-detail?id=' + id });
  },

  goTab(e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});

function requestAsync(options) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: options.url,
      method: options.method || 'GET',
      data: options.data || {},
      header: options.header || {},
      success: resolve,
      fail: reject,
    });
  });
}

function formatDateTime(iso) {
  if (!iso) return '—';
  var d = new Date(iso);
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  var h = String(d.getHours()).padStart(2, '0');
  var min = String(d.getMinutes()).padStart(2, '0');
  return y + '-' + m + '-' + day + ' ' + h + ':' + min;
}
