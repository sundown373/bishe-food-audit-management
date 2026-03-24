const app = getApp();

const TASK_STATUS_LABELS = ['待接单', '进行中', '已完成', '已取消'];
const SUB_STATUS_LABELS = ['待审核', '已审核', '已驳回'];

Page({
  data: {
    taskId: null,
    task: null,
    submissions: [],
    displaySubmissions: [],
    statusLabel: '',
    loading: true,
  },

  onLoad(options) {
    const id = options.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ taskId: id });
    this.loadDetail(id);
  },

  onShow() {
    if (this.data.taskId) this.loadDetail(this.data.taskId);
  },

  loadDetail(id) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/tasks/${id}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const task = res.data.data;
          const submissions = (task.submissions || []).map((s) => ({
            ...s,
            statusLabel: SUB_STATUS_LABELS[s.status] != null ? SUB_STATUS_LABELS[s.status] : '待审核',
            createdText: s.created_at ? formatDateTime(s.created_at) : '—',
          }));
          const displaySubmissions = submissions.slice(0, 3);
          const statusLabel = TASK_STATUS_LABELS[task.status] != null ? TASK_STATUS_LABELS[task.status] : '待接单';
          const deadlineText = task.deadline ? formatDateTime(task.deadline) : '—';
          this.setData({
            task: { ...task, deadlineText },
            submissions,
            displaySubmissions,
            statusLabel,
            loading: false,
          });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  goStore() {
    const storeId = this.data.task && this.data.task.store_id;
    if (storeId) wx.navigateTo({ url: `/pages/headquarters/store-detail?id=${storeId}` });
  },

  goReviewList() {
    const taskId = this.data.taskId;
    if (taskId) wx.navigateTo({ url: `/pages/headquarters/submission-review-list?taskId=${taskId}` });
  },

  goReviewDetail(e) {
    const id = e.currentTarget.dataset.id;
    const taskId = this.data.taskId;
    if (id && taskId) wx.navigateTo({ url: `/pages/headquarters/submission-review-detail?taskId=${taskId}&id=${id}` });
  },

  onEdit() {
    const id = this.data.taskId;
    if (id) wx.navigateTo({ url: `/pages/headquarters/task-edit?id=${id}` });
  },

  stopAccepting() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.showLoading({ title: '提交中...' });
    wx.request({
      url: `${baseUrl}/api/tasks/${this.data.taskId}`,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: { accepting_stopped: true },
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '已停止接单', icon: 'success' });
          this.loadDetail(this.data.taskId);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  cancelTask() {
    const task = this.data.task;
    if (!task || task.status === 3) return;
    wx.showModal({
      title: '确认取消',
      content: '取消后任务将不可再被接单，确定要取消该任务吗？',
      success: (res) => {
        if (!res.confirm) return;
        const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
        wx.showLoading({ title: '提交中...' });
        wx.request({
          url: `${baseUrl}/api/tasks/${this.data.taskId}`,
          method: 'PUT',
          header: { 'content-type': 'application/json' },
          data: { status: 3 },
          success: (req) => {
            wx.hideLoading();
            if (req.data && req.data.code === 200) {
              wx.showToast({ title: '已取消', icon: 'success' });
              this.loadDetail(this.data.taskId);
            } else {
              wx.showToast({ title: (req.data && req.data.message) || '操作失败', icon: 'none' });
            }
          },
          fail: () => {
            wx.hideLoading();
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      },
    });
  },
});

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
