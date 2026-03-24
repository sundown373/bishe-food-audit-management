// 总部首页：工作台概览
const app = getApp();
const STATUS_LABELS = ['待接单', '进行中', '已完成', '已取消'];

Page({
  data: {
    userInfo: null,
    loading: true,
    stats: {
      stores_count: 0,
      tasks_total: 0,
      pending_review_count: 0,
      tasks_pending: 0,
      tasks_in_progress: 0,
      tasks_done: 0,
      tasks_cancelled: 0,
    },
    appealPendingCount: 0,
    recentTasks: [],
    recentFeedbacks: [],
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.reLaunch({ url: '/pages/index/index' }), 1500);
      return;
    }
    this.setData({ userInfo });
    this.loadDashboard();
  },

  onShow() {
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo });
  },

  loadDashboard() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    wx.request({
      url: `${baseUrl}/api/stats/hq-home`,
      method: 'GET',
      data: { headquarters_id: userInfo.id },
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const d = res.data.data;
          const rawTasks = d.recent_tasks || [];
          const recentTasks = rawTasks.map((t) => ({
            ...t,
            statusLabel: STATUS_LABELS[t.status] || '待接单',
            deadlineText: t.deadline ? formatDeadline(t.deadline) : '—',
          }));
          const rawFb = d.recent_feedbacks || [];
          const recentFeedbacks = rawFb.map((f) => ({
            ...f,
            createdText: f.created_at ? formatDateTime(f.created_at) : '—',
          }));
          this.setData({
            stats: d.stats || this.data.stats,
            appealPendingCount: d.appeal_pending_count != null ? d.appeal_pending_count : 0,
            recentTasks,
            recentFeedbacks,
            loading: false,
          });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  onPullDownRefresh() {
    this.loadDashboard();
    wx.stopPullDownRefresh();
  },

  goAuditTasks() {
    wx.navigateTo({ url: '/pages/headquarters/task-audit-board' });
  },

  goPublishTask() {
    wx.redirectTo({ url: '/pages/headquarters/task' });
  },

  goStores() {
    wx.redirectTo({ url: '/pages/headquarters/store' });
  },

  goTasks() {
    wx.redirectTo({ url: '/pages/headquarters/task' });
  },

  goStats() {
    wx.redirectTo({ url: '/pages/headquarters/stats' });
  },

  goAppealHandle() {
    wx.navigateTo({ url: '/pages/headquarters/appeal-list' });
  },

  goInspectorManage() {
    wx.navigateTo({ url: '/pages/headquarters/inspector-list' });
  },

  goTaskDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/headquarters/task-detail?id=${id}` });
  },

  goFeedbackDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/headquarters/feedback-detail?id=${id}` });
  },

  goTab(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url });
  },

  onLogout() {
    wx.clearStorageSync();
    wx.reLaunch({ url: '/pages/index/index' });
  },
});

function formatDeadline(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}-${day} ${h}:${min}`;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${h}:${min}`;
}
