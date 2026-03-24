const app = getApp();
const echarts = require('../../ec-canvas/echarts');

Page({
  data: {
    userInfo: null,
    loading: true,
    refreshing: false,
    // 总部概览
    dashboard: {
      stores_count: 0,
      tasks_total: 0,
      tasks_pending: 0,
      tasks_in_progress: 0,
      tasks_done: 0,
      tasks_cancelled: 0,
      pending_review_count: 0,
    },
    // 服务韧性指数
    month: '',
    resilienceList: [],
    resilienceAvg: null,
    resilienceTop5: [],
    // echarts 组件配置（本地 ec-canvas）
    ecTaskStatus: { lazyLoad: true },
    ecResilienceBar: { lazyLoad: true },
    ecResilienceMulti: { lazyLoad: true },
    ecResilienceScatter: { lazyLoad: true },
    ecTrendDimensions: { lazyLoad: true },
    ecTrendResilience: { lazyLoad: true },
    ecTrendTimely: { lazyLoad: true },
    trendMonths: [],
    trendDimensions: {},
    trendResilience: [],
    trendTimely: [],
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.reLaunch({ url: '/pages/index/index' }), 1500);
      return;
    }
    const month = this._currentMonth();
    this.setData({ userInfo, month });
  },

  onReady() {
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo && userInfo.id) {
      this.loadAll();
    }
  },

  onShow() {
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo });
  },

  loadAll() {
    this.setData({ loading: true });
    this.loadDashboard();
    this.loadResilience();
    this.loadTrends();
  },

  loadDashboard() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    wx.request({
      url: `${baseUrl}/api/stats/dashboard`,
      method: 'GET',
      data: { headquarters_id: userInfo.id },
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          this.setData({ dashboard: res.data.data }, () => {
            this.initTaskStatusChart();
          });
        } else {
          this.initTaskStatusChart();
        }
      },
      fail: () => {},
      complete: () => {
        this.setData({ loading: false });
      },
    });
  },

  loadResilience() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    const month = this.data.month;
    wx.request({
      url: `${baseUrl}/api/stats/resilience`,
      method: 'GET',
      data: { month, headquarters_id: userInfo.id },
      success: (res) => {
        if (res.data && res.data.code === 200) {
          const list = (res.data.data || []).map((r) => ({
            ...r,
            comprehensive_index: Number(r.comprehensive_index || 0),
          }));
          let avg = null;
          if (list.length > 0) {
            const sum = list.reduce((acc, it) => acc + (it.comprehensive_index || 0), 0);
            avg = Math.round((sum / list.length) * 100) / 100;
          }
          const top5 = list.slice().sort((a, b) => b.comprehensive_index - a.comprehensive_index).slice(0, 5);
          this.setData(
            {
              resilienceList: list,
              resilienceAvg: avg,
              resilienceTop5: top5,
            },
            () => {
              this.initResilienceBarChart();
              this.initResilienceMultiChart();
              this.initResilienceScatterChart();
            },
          );
        } else {
          this.initResilienceBarChart();
        }
      },
      fail: () => {},
    });
  },

  onMonthInput(e) {
    const v = (e.detail && e.detail.value) || '';
    this.setData({ month: v });
  },

  onMonthConfirm() {
    this.loadResilience();
  },

  onRefresh() {
    if (this.data.refreshing) return;
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    this.setData({ refreshing: true });
    wx.request({
      url: `${baseUrl}/api/stats/refresh`,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { headquarters_id: userInfo.id },
      success: (res) => {
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          this.loadDashboard();
          this.loadResilience();
          this.loadTrends();
        } else {
          wx.showToast({ title: res.data && res.data.message || '刷新失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
      complete: () => {
        this.setData({ refreshing: false });
      },
    });
  },

  _currentMonth() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  },

  goTab(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url });
  },

  // ====== 图表初始化与 option 生成 ======
  loadTrends() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) return;
    wx.request({
      url: `${baseUrl}/api/stats/headquarters/trends`,
      method: 'GET',
      data: { headquarters_id: userInfo.id, months: 6 },
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const d = res.data.data;
          this.setData({
            trendMonths: d.months || [],
            trendDimensions: d.avg_dimensions || {},
            trendResilience: d.avg_resilience || [],
            trendTimely: d.avg_timely_rate || [],
          });
          this.initTrendDimensionsChart();
          this.initTrendResilienceChart();
          this.initTrendTimelyChart();
        }
      },
    });
  },
  initTaskStatusChart() {
    if (this.taskStatusChartInited) {
      if (this.taskStatusChart) {
        this.taskStatusChart.setOption(this._buildTaskStatusOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#taskStatusChart');
    if (!comp) return;
    this.taskStatusChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildTaskStatusOption());
      this.taskStatusChart = chart;
      return chart;
    });
  },

  initResilienceBarChart() {
    if (!this.data.resilienceList || !this.data.resilienceList.length) {
      return;
    }
    if (this.resilienceBarChartInited) {
      if (this.resilienceBarChart) {
        this.resilienceBarChart.setOption(this._buildResilienceBarOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#resilienceBarChart');
    if (!comp) return;
    this.resilienceBarChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildResilienceBarOption());
      this.resilienceBarChart = chart;
      return chart;
    });
  },

  initResilienceMultiChart() {
    if (!this.data.resilienceList || !this.data.resilienceList.length) {
      return;
    }
    if (this.resilienceMultiChartInited) {
      if (this.resilienceMultiChart) {
        this.resilienceMultiChart.setOption(this._buildResilienceMultiOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#resilienceMultiChart');
    if (!comp) return;
    this.resilienceMultiChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildResilienceMultiOption());
      this.resilienceMultiChart = chart;
      return chart;
    });
  },

  initResilienceScatterChart() {
    if (!this.data.resilienceList || !this.data.resilienceList.length) {
      return;
    }
    if (this.resilienceScatterChartInited) {
      if (this.resilienceScatterChart) {
        this.resilienceScatterChart.setOption(this._buildResilienceScatterOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#resilienceScatterChart');
    if (!comp) return;
    this.resilienceScatterChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildResilienceScatterOption());
      this.resilienceScatterChart = chart;
      return chart;
    });
  },

  initTrendDimensionsChart() {
    if (this.trendDimensionsChartInited) {
      if (this.trendDimensionsChart) {
        this.trendDimensionsChart.setOption(this._buildTrendDimensionsOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#trendDimensionsChart');
    if (!comp) return;
    this.trendDimensionsChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildTrendDimensionsOption());
      this.trendDimensionsChart = chart;
      return chart;
    });
  },

  initTrendResilienceChart() {
    if (this.trendResilienceChartInited) {
      if (this.trendResilienceChart) {
        this.trendResilienceChart.setOption(this._buildTrendResilienceOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#trendResilienceChart');
    if (!comp) return;
    this.trendResilienceChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildTrendResilienceOption());
      this.trendResilienceChart = chart;
      return chart;
    });
  },

  initTrendTimelyChart() {
    if (this.trendTimelyChartInited) {
      if (this.trendTimelyChart) {
        this.trendTimelyChart.setOption(this._buildTrendTimelyOption(), true);
      }
      return;
    }
    const comp = this.selectComponent('#trendTimelyChart');
    if (!comp) return;
    this.trendTimelyChartInited = true;
    comp.init((canvas, width, height, dpr) => {
      const chart = echarts.init(canvas, null, {
        width,
        height,
        devicePixelRatio: dpr,
      });
      canvas.setChart(chart);
      chart.setOption(this._buildTrendTimelyOption());
      this.trendTimelyChart = chart;
      return chart;
    });
  },

  _buildTaskStatusOption() {
    const d = this.data.dashboard || {};
    const data = [
      { value: d.tasks_pending || 0, name: '待接单' },
      { value: d.tasks_in_progress || 0, name: '进行中' },
      { value: d.tasks_done || 0, name: '已完成' },
      { value: d.tasks_cancelled || 0, name: '已取消' },
    ];
    return {
      tooltip: { trigger: 'item' },
      legend: { bottom: 0 },
      series: [
        {
          name: '任务状态',
          type: 'pie',
          radius: ['50%', '70%'],
          avoidLabelOverlap: false,
          label: { show: false, position: 'center' },
          emphasis: {
            label: { show: true, fontSize: 16, fontWeight: 'bold' },
          },
          labelLine: { show: false },
          data,
        },
      ],
    };
  },

  _buildResilienceBarOption() {
    const list = this.data.resilienceList || [];
    const names = list.map((x) => x.store_name || `门店${x.store_id}`);
    const scores = list.map((x) => x.comprehensive_index || 0);
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 20, bottom: 40, top: 30 },
      xAxis: {
        type: 'category',
        data: names,
        axisLabel: { rotate: 45, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        name: '综合指数',
        max: 100,
      },
      series: [
        {
          type: 'bar',
          data: scores,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#52c41a' },
              { offset: 1, color: '#1890ff' },
            ]),
          },
        },
      ],
    };
  },

  _buildResilienceMultiOption() {
    const list = this.data.resilienceList || [];
    const names = list.map((x) => x.store_name || `门店${x.store_id}`);
    const positive = list.map((x) => (x.positive_rate || 0) * 100);
    const timely = list.map((x) => (x.rectification_timeliness_rate || 0) * 100);
    const improve = list.map((x) => (x.rectification_quality_improvement || 0) * 100);
    return {
      tooltip: { trigger: 'axis' },
      legend: { top: 0, data: ['好评率', '整改及时率', '质量提升度'] },
      grid: { left: 40, right: 20, bottom: 40, top: 30 },
      xAxis: {
        type: 'category',
        data: names,
        axisLabel: { rotate: 45, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        name: '%',
        max: 100,
      },
      series: [
        { name: '好评率', type: 'bar', data: positive },
        { name: '整改及时率', type: 'bar', data: timely },
        { name: '质量提升度', type: 'bar', data: improve },
      ],
    };
  },

  _buildResilienceScatterOption() {
    const list = this.data.resilienceList || [];
    const data = list.map((x) => [
      (x.rectification_timeliness_rate || 0) * 100,
      (x.rectification_quality_improvement || 0) * 100,
      x.comprehensive_index || 0,
      x.store_name || `门店${x.store_id}`,
    ]);
    return {
      tooltip: {
        trigger: 'item',
        formatter: (p) => {
          const [x, y, z, name] = p.data;
          return `${name}<br/>整改及时率：${x.toFixed(1)}%<br/>质量提升度：${y.toFixed(1)}%<br/>综合指数：${z.toFixed(1)}分`;
        },
      },
      xAxis: {
        type: 'value',
        name: '整改及时率(%)',
        max: 100,
      },
      yAxis: {
        type: 'value',
        name: '质量提升度(%)',
        max: 100,
      },
      series: [
        {
          type: 'scatter',
          symbolSize: (val) => 8 + (val[2] || 0) / 10,
          data,
          itemStyle: { color: '#40a9ff' },
        },
      ],
    };
  },

  _buildTrendDimensionsOption() {
    const months = this.data.trendMonths || [];
    const dims = this.data.trendDimensions || {};
    const dimLabels = {
      dish: '菜品',
      service: '服务',
      environment: '环境',
      hygiene: '卫生',
      value: '性价比',
      safety: '安全',
    };
    const series = [];
    const colorMap = {
      dish: '#ff4d4f',
      service: '#40a9ff',
      environment: '#73d13d',
      hygiene: '#faad14',
      value: '#9254de',
      safety: '#13c2c2',
    };
    Object.keys(dims).forEach((k) => {
      const name = dimLabels[k] || k;
      series.push({
        name,
        type: 'line',
        data: dims[k] || [],
        smooth: true,
        symbol: 'circle',
        showSymbol: false,
        lineStyle: { width: 2, color: colorMap[k] || undefined },
      });
    });
    return {
      tooltip: { trigger: 'axis' },
      legend: { top: 0 },
      grid: { left: 40, right: 20, bottom: 40, top: 30 },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '平均评分', max: 5 },
      series,
    };
  },

  _buildTrendResilienceOption() {
    const months = this.data.trendMonths || [];
    const data = this.data.trendResilience || [];
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 20, bottom: 40, top: 30 },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '综合指数', max: 100 },
      series: [
        {
          name: '服务韧性指数',
          type: 'line',
          data,
          smooth: true,
          symbol: 'circle',
          showSymbol: false,
          lineStyle: { width: 2, color: '#1890ff' },
        },
      ],
    };
  },

  _buildTrendTimelyOption() {
    const months = this.data.trendMonths || [];
    const data = (this.data.trendTimely || []).map((x) => (x || 0) * 100);
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 40, right: 20, bottom: 40, top: 30 },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '整改及时率(%)', max: 100 },
      series: [
        {
          name: '整改及时率',
          type: 'line',
          data,
          smooth: true,
          symbol: 'circle',
          showSymbol: false,
          lineStyle: { width: 2, color: '#52c41a' },
        },
      ],
    };
  },
});
