const app = getApp();
const echarts = require('../../ec-canvas/echarts');

Page({
  data: {
    userInfo: null,
    storeList: [],
    loading: true,
    storeEc: { lazyLoad: true },
  },

  onLoad() {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadStoresAndTrends();
  },

  loadStoresAndTrends() {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var u = this.data.userInfo;
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/stores',
      method: 'GET',
      data: { manager_id: u.id },
      success: function (res) {
        var rows = (res.data && res.data.data) || [];
        if (!rows.length) {
          that.setData({ storeList: [], loading: false });
          return;
        }
        // 预先构造列表，每家店一张图
        var list = rows.map(function (s) {
          return {
            store_id: s.id,
            store_name: s.name,
            months: [],
            resilience: [],
            timely_rate: [],
            dim_labels: null,
            avg_dimensions: null,
          };
        });
        that.setData({ storeList: list, loading: false }, function () {
          // 逐店加载趋势
          list.forEach(function (item, idx) {
            that._loadStoreTrend(item.store_id, idx);
          });
        });
      },
      fail: function () {
        that.setData({ loading: false });
      },
    });
  },

  _loadStoreTrend(storeId, index) {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/stats/store/trends',
      method: 'GET',
      data: { store_id: storeId, months: 6 },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var d = res.data.data || {};
          var keyBase = 'storeList[' + index + ']';
          var update = {};
          update[keyBase + '.months'] = d.months || [];
          update[keyBase + '.resilience'] = d.resilience || [];
          update[keyBase + '.timely_rate'] = d.timely_rate || [];
          update[keyBase + '.dim_labels'] = d.dim_labels || null;
          update[keyBase + '.avg_dimensions'] = d.avg_dimensions || null;
          that.setData(update, function () {
            that.initStoreChart(storeId, index);
          });
        }
      },
    });
  },

  initStoreChart(storeId, index) {
    var list = this.data.storeList || [];
    var item = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].store_id === storeId) {
        item = list[i];
        break;
      }
    }
    if (!item || !item.months || !item.months.length) return;
    var months = item.months;
    var resVals = (item.resilience || []).map(function (v) { return Math.round((Number(v || 0)) * 100) / 100; });
    var timelyVals = (item.timely_rate || []).map(function (v) { return Math.round((Number(v || 0)) * 100) / 100; });
    var option = {
      tooltip: { trigger: 'axis' },
      legend: { data: ['综合指数', '整改及时率'], top: 8 },
      grid: { left: 30, right: 20, top: 50, bottom: 30, containLabel: true },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '值' },
      series: [
        { name: '综合指数', type: 'line', smooth: true, data: resVals },
        { name: '整改及时率', type: 'line', smooth: true, data: timelyVals },
      ],
    };
    var compId = '#storeChart-' + storeId;
    var chartComp = this.selectComponent(compId);
    if (!chartComp) return;
    chartComp.init(function (canvas, width, height, dpr) {
      var chart = echarts.init(canvas, null, { width: width, height: height, devicePixelRatio: dpr });
      canvas.setChart(chart);
      chart.setOption(option);
      return chart;
    });

    // 维度趋势图
    var dims = item.avg_dimensions || {};
    var labels = item.dim_labels || {};
    var series = [];
    var keyOrder = ['dish', 'service', 'environment', 'hygiene', 'value', 'safety'];
    for (var j = 0; j < keyOrder.length; j++) {
      var k = keyOrder[j];
      var name = labels[k] || k;
      var dataArr = dims && dims[k] ? dims[k].map(function (v) {
        return Math.round((Number(v || 0)) * 100) / 100;
      }) : [];
      series.push({
        name: name,
        type: 'line',
        smooth: true,
        data: dataArr,
      });
    }
    if (!series.length) return;
    var dimOption = {
      tooltip: { trigger: 'axis' },
      legend: { type: 'scroll', top: 8, data: series.map(function (s) { return s.name; }) },
      grid: { left: 30, right: 20, top: 50, bottom: 30, containLabel: true },
      xAxis: { type: 'category', data: months },
      yAxis: { type: 'value', name: '评分' },
      series: series,
    };
    var dimCompId = '#storeDimChart-' + storeId;
    var dimComp = this.selectComponent(dimCompId);
    if (!dimComp) return;
    dimComp.init(function (canvas2, width2, height2, dpr2) {
      var chart2 = echarts.init(canvas2, null, { width: width2, height: height2, devicePixelRatio: dpr2 });
      canvas2.setChart(chart2);
      chart2.setOption(dimOption);
      return chart2;
    });
  },

  goTab(e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});
