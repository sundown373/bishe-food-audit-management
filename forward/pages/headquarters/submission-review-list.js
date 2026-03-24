const app = getApp();
const SUB_STATUS_LABELS = ['待审核', '已审核', '已驳回'];

Page({
  data: {
    taskId: null,
    task: null,
    submissions: [],
    loading: true,
  },

  onLoad(options) {
    const taskId = options.taskId;
    if (!taskId) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ taskId });
    this.loadList(taskId);
  },

  loadList(taskId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/tasks/${taskId}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const task = res.data.data;
          const raw = (task.submissions || []).map((s) => ({
            ...s,
            statusLabel: SUB_STATUS_LABELS[s.status] != null ? SUB_STATUS_LABELS[s.status] : '待审核',
            createdText: s.created_at ? formatDateTime(s.created_at) : '—',
          }));
          const submissions = raw.sort((a, b) => {
            if (a.status !== b.status) return a.status - b.status;
            return new Date(b.created_at || 0) - new Date(a.created_at || 0);
          });
          this.setData({
            task: { title: task.title, store_name: task.store_name },
            submissions,
            loading: false,
          });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    const taskId = this.data.taskId;
    if (id && taskId) wx.navigateTo({ url: `/pages/headquarters/submission-review-detail?taskId=${taskId}&id=${id}` });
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
