const app = getApp();
const echarts = require('../../ec-canvas/echarts');

const STATUS_LABELS = ['未开业/关闭', '营业', '停业整改', '营业整改'];
const STATUS_LIST = [
  { value: 0, label: '未开业/关闭' },
  { value: 1, label: '营业' },
  { value: 2, label: '停业整改' },
  { value: 3, label: '营业整改' },
];

Page({
  data: {
    store: null,
    storeId: null,
    loading: true,
    imageUrls: [],
    managerText: '未指派店长',
    statusLabel: '未开业',
    statusList: STATUS_LIST,
    statusIndex: 0,
    resilienceHistory: [],
    defaultImage: '/images/bg.png',
    showAssignManager: false,
    cuisineText: '',
    signatureDishesText: '',
    // role
    roleType: 0,
    // 门店动态与监控：趋势图
    ecStoreDims: { lazyLoad: true },
    ecStoreRes: { lazyLoad: true },
    ecStoreTimely: { lazyLoad: true },
    trendMonths: [],
    trendDimensions: {},
    trendResilience: [],
    trendTimely: [],
    // 相关任务与点评
    taskList: [],
    rectifyTaskList: [],
    feedbackList: [],
  },

  onLoad(options) {
    const id = options.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    const userInfo = wx.getStorageSync('userInfo') || {};
    const showAssignManager = userInfo.role_type === 1;
    this.setData({ storeId: id, showAssignManager: showAssignManager, roleType: userInfo.role_type || 0 });
    this.loadDetail(id);
    this.loadResilience(id);
    this.loadStoreTrends(id);
    this.loadRelatedTasks(id);
    this.loadFeedbacks(id);
  },

  onReady() {
    // 若数据先于组件就绪返回，则在 onReady 再初始化一次图表
    if (this.data.trendMonths && this.data.trendMonths.length) {
      this.initStoreDimChart();
      this.initStoreResChart();
      this.initStoreTimelyChart();
    }
  },

  onShow() {
    if (this.data.storeId && this.data.store) this.loadDetail(this.data.storeId);
  },

  loadDetail(id) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/stores/${id}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const store = res.data.data;
          const imageUrls = (store.image_urls && store.image_urls.length) ? app.toFullImageUrls(store.image_urls) : [];
          const managerText = store.manager_id ? ('已指派（' + (store.manager_nickname || '未设置昵称') + '）') : '未指派店长';
          const statusLabel = STATUS_LABELS[store.status] || STATUS_LABELS[0];
          let statusIndex = STATUS_LIST.findIndex((x) => x.value === store.status);
          if (statusIndex < 0) statusIndex = 0;
          const cuisineList = Array.isArray(store.cuisine) ? store.cuisine : (store.cuisine ? [String(store.cuisine)] : []);
          const cuisineText = cuisineList.length ? cuisineList.join('、') : '';
          const dishList = Array.isArray(store.signature_dishes) ? store.signature_dishes : [];
          const signatureDishesText = dishList.length ? dishList.join('、') : '';
          this.setData({ store, loading: false, imageUrls, managerText, statusLabel, statusIndex, cuisineText, signatureDishesText });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  loadResilience(storeId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/stats/resilience/store/${storeId}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data && res.data.data.history) {
          this.setData({ resilienceHistory: res.data.data.history });
        }
      },
    });
  },

  loadStoreTrends(storeId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/stats/store/trends`,
      method: 'GET',
      data: { store_id: storeId, months: 6 },
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const d = res.data.data;
          this.setData(
            {
              trendMonths: d.months || [],
              trendDimensions: d.avg_dimensions || {},
              trendResilience: d.resilience || [],
              trendTimely: d.timely_rate || [],
            },
            () => {
              this.initStoreDimChart();
              this.initStoreResChart();
              this.initStoreTimelyChart();
            }
          );
        }
      },
    });
  },

  loadRelatedTasks(storeId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const roleType = this.data.roleType;
    const userInfo = wx.getStorageSync('userInfo') || {};
    if (roleType === 3) {
      wx.request({
        url: `${baseUrl}/api/tasks/rectify`,
        method: 'GET',
        data: { manager_id: userInfo.id, store_id: storeId },
        success: (res) => {
          if (res.data && res.data.code === 200) {
            this.setData({ rectifyTaskList: res.data.data || [] });
          }
        },
      });
      return;
    }
    wx.request({
      url: `${baseUrl}/api/tasks`,
      method: 'GET',
      data: { store_id: storeId },
      success: (res) => {
        if (res.data && res.data.code === 200) {
          const statusMap = { 0: '待接单', 1: '进行中', 2: '已完成', 3: '已取消' };
          const rows = (res.data.data || []).map((t) => ({
            ...t,
            status_text: statusMap[t.status] || ('状态 ' + t.status),
          }));
          this.setData({ taskList: rows });
        }
      },
    });
  },

  loadFeedbacks(storeId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/feedbacks`,
      method: 'GET',
      data: { store_id: storeId },
      success: (res) => {
        if (res.data && res.data.code === 200) {
          const rows = (res.data.data || []).map((r) => ({
            ...r,
            user_avatar_url: app.toFullImageUrl(r.user_avatar_url),
          }));
          this.setData({ feedbackList: rows });
        }
      },
    });
  },

  goTaskDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/headquarters/task-detail?id=${id}` });
  },

  goRectifyDetail(e) {
    const submissionId = e.currentTarget.dataset.submissionId;
    if (!submissionId) return;
    wx.navigateTo({ url: `/pages/manager/rectify-detail?task_submission_id=${submissionId}` });
  },

  goFeedbackDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/headquarters/feedback-detail?id=${id}` });
  },

  initStoreDimChart() {
    const months = this.data.trendMonths || [];
    if (!months.length) return;
    const dims = this.data.trendDimensions || {};
    const labels = {
      dish: '菜品',
      service: '服务',
      environment: '环境',
      hygiene: '卫生',
      value: '性价比',
      safety: '安全',
    };
    const series = Object.keys(labels).map((k) => ({
      name: labels[k],
      type: 'line',
      smooth: true,
      data: (dims[k] || []).map((v) => Math.round((Number(v || 0)) * 100) / 100),
    }));
    const option = {
      tooltip: { trigger: 'axis' },
      legend: { type: 'scroll', top: 8, data: series.map((s) => s.name) },
      grid: { left: 30, right: 20, top: 50, bottom: 30, containLabel: true },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '评分' },
      series,
    };
    const chartComp = this.selectComponent('#storeDimChart');
    if (!chartComp) return;
    chartComp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, { width, height, devicePixelRatio: dpr });
      canvas.setChart(chart);
      chart.setOption(option);
      return chart;
    });
  },

  initStoreResChart() {
    const months = this.data.trendMonths || [];
    if (!months.length) return;
    const vals = (this.data.trendResilience || []).map((v) => Math.round(Number(v || 0) * 100) / 100);
    const option = {
      tooltip: { trigger: 'axis' },
      grid: { left: 30, right: 20, top: 18, bottom: 30, containLabel: true },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '综合' },
      series: [{ name: '综合指数', type: 'line', smooth: true, data: vals }],
    };
    const chartComp = this.selectComponent('#storeResChart');
    if (!chartComp) return;
    chartComp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, { width, height, devicePixelRatio: dpr });
      canvas.setChart(chart);
      chart.setOption(option);
      return chart;
    });
  },

  initStoreTimelyChart() {
    const months = this.data.trendMonths || [];
    if (!months.length) return;
    const vals = (this.data.trendTimely || []).map((v) => Math.round(Number(v || 0) * 100) / 100);
    const option = {
      tooltip: { trigger: 'axis' },
      grid: { left: 30, right: 20, top: 18, bottom: 30, containLabel: true },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '及时率' },
      series: [{ name: '整改及时率', type: 'line', smooth: true, data: vals }],
    };
    const chartComp = this.selectComponent('#storeTimelyChart');
    if (!chartComp) return;
    chartComp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, { width, height, devicePixelRatio: dpr });
      canvas.setChart(chart);
      chart.setOption(option);
      return chart;
    });
  },

  onEdit() {
    const id = this.data.store && this.data.store.id;
    if (id) wx.navigateTo({ url: `/pages/headquarters/store-edit?id=${id}` });
    else wx.showToast({ title: '编辑页开发中', icon: 'none' });
  },

  onAssignManager() {
    var store = this.data.store;
    if (!store || !store.id) {
      wx.showToast({ title: '店铺信息异常', icon: 'none' });
      return;
    }
    var userInfo = wx.getStorageSync('userInfo');
    var headquartersId = store.headquarters_id || (userInfo && userInfo.id) || '';
    wx.navigateTo({
      url: '/pages/headquarters/manager-picker?store_id=' + store.id + '&headquarters_id=' + headquartersId + '&store_name=' + encodeURIComponent(store.name || ''),
    });
  },

  onStatusChange(e) {
    const idx = (e.detail && e.detail.value) != null ? Number(e.detail.value) : 0;
    const status = STATUS_LIST[idx] ? STATUS_LIST[idx].value : 0;
    this.setData({ statusIndex: idx });
    this.doUpdateStatus(status);
  },

  doUpdateStatus(status) {
    const storeId = this.data.storeId;
    const userInfo = wx.getStorageSync('userInfo') || {};
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.showLoading({ title: '更新中...' });
    wx.request({
      url: `${baseUrl}/api/stores/${storeId}`,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: { user_id: userInfo.id, status: status },
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '已更新', icon: 'success' });
          this.loadDetail(storeId);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '更新失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
