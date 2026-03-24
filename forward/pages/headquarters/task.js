const app = getApp();

// 任务状态：0=待接单 1=进行中 2=已完成 3=已取消
const TABS = [
  { value: '', label: '全部' },
  { value: 0, label: '待接单' },
  { value: 1, label: '进行中' },
  { value: 2, label: '已完成' },
  { value: 3, label: '已取消' },
];
const STATUS_LABELS = ['待接单', '进行中', '已完成', '已取消'];

Page({
  data: {
    tabs: TABS,
    tabIndex: 0,
    list: [],
    loading: true,
    empty: false,
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.reLaunch({ url: '/pages/index/index' }), 1500);
      return;
    }
    this.setData({ userInfo });
    this.loadList();
  },

  onShow() {},

  onTabChange(e) {
    const idx = e.currentTarget.dataset.index;
    this.setData({ tabIndex: idx });
    this.loadList();
  },

  loadList() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      this.setData({ loading: false });
      return;
    }
    this.setData({ loading: true });
    const status = TABS[this.data.tabIndex].value;
    let url = `${baseUrl}/api/tasks?headquarters_id=${userInfo.id}`;
    if (status !== '') url += `&status=${status}`;

    wx.request({
      url,
      method: 'GET',
      success: (res) => {
        const raw = (res.data && res.data.data) || [];
        const list = raw.map((t) => ({
          ...t,
          statusLabel: STATUS_LABELS[t.status] || '待接单',
          deadlineText: t.deadline ? formatDeadline(t.deadline) : '—',
        }));
        this.setData({ list, loading: false, empty: list.length === 0 });
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  onPullDownRefresh() {
    this.loadList();
    wx.stopPullDownRefresh();
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/headquarters/task-detail?id=${id}` });
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/headquarters/task-add' });
  },

  goTab(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url });
  },
});

function formatDeadline(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${h}:${min}`;
}
