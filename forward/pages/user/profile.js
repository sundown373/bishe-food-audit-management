var app = getApp();

function formatDate(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function formatRate(v) {
  if (v == null || v === '') return '—';
  return (Math.round(v * 10000) / 100) + '%';
}

function formatLastLogin(v) {
  if (v == null || v === '') return '—';
  if (typeof v === 'string') return v.slice(0, 16).replace('T', ' ');
  if (typeof v === 'number') return formatDate(new Date(v).toISOString()) + ' ' + new Date(v).toTimeString().slice(0, 5);
  return '—';
}

function formatArrayDisplay(arr) {
  if (Array.isArray(arr) && arr.length) return arr.join('、');
  if (typeof arr === 'string') {
    try {
      var a = JSON.parse(arr);
      return Array.isArray(a) && a.length ? a.join('、') : '未设置';
    } catch (e) { return arr || '未设置'; }
  }
  return '未设置';
}

Page({
  data: {
    userInfo: null,
    profile: null,
    impact: null,
    loading: true,
    roleText: '用户',
    createdText: '',
    lastLoginText: '—',
    timeSlotsText: '未设置',
    cuisineText: '未设置',
  },

  onLoad() {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadUserInfo();
  },

  onShow() {
    var userInfo = wx.getStorageSync('userInfo');
    if (userInfo) this.setData({ userInfo: userInfo });
    if (this.data.userInfo && this.data.userInfo.id) this.loadUserInfo();
  },

  loadUserInfo() {
    var baseUrl = app.globalData && app.globalData.baseUrl ? app.globalData.baseUrl : 'http://127.0.0.1:5000';
    var uid = this.data.userInfo && this.data.userInfo.id;
    if (!uid) { this.setData({ loading: false }); return; }
    var that = this;
    this.setData({ loading: true });
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: uid, detail: 1 },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var d = res.data.data;
          var roleMap = { 1: '总部', 2: '用户', 3: '店长', 4: '第三方质检' };
          var profile = d.profile || null;
          var impact = d.impact || null;
          that.setData({
            userInfo: {
              id: d.id,
              role_type: d.role_type,
              nickname: d.nickname,
              phone: d.phone,
              avatar_url: d.avatar_url,
              address: d.address,
              rating: d.rating,
              status: d.status,
              max_accept_distance: d.max_accept_distance,
              created_at: d.created_at,
              last_login_at: d.last_login_at,
            },
            profile: profile,
            impact: impact,
            roleText: roleMap[d.role_type] || '用户',
            createdText: formatDate(d.created_at),
            lastLoginText: formatLastLogin(d.last_login_at),
            timeSlotsText: formatArrayDisplay(profile && profile.preferred_time_slots),
            cuisineText: formatArrayDisplay(profile && profile.cuisine_preferences),
            loading: false,
          });
        } else {
          that.setData({ loading: false });
        }
      },
      fail: function () { that.setData({ loading: false }); },
    });
  },

  formatDate: formatDate,
  formatRate: formatRate,

  goEdit() {
    wx.navigateTo({ url: '/pages/user/profile-edit' });
  },

  goCouponList() {
    wx.navigateTo({ url: '/pages/user/coupon-list' });
  },

  goTab(e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },

  onLogout() {
    wx.clearStorageSync();
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
