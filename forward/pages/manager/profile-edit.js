const app = getApp();

var FIELDS = {
  nickname: { label: '昵称', placeholder: '请输入昵称' },
  phone: { label: '手机号', placeholder: '请输入手机号' },
  address: { label: '地址', placeholder: '请输入常驻地址（便于总部指派参考）' },
};

Page({
  data: {
    field: '',
    fieldLabel: '',
    placeholder: '',
    value: '',
  },

  onLoad: function (options) {
    var field = options.field || '';
    var conf = FIELDS[field];
    if (!conf) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    var userInfo = wx.getStorageSync('userInfo');
    var value = (userInfo && userInfo[field]) || '';
    this.setData({
      field: field,
      fieldLabel: conf.label,
      placeholder: conf.placeholder,
      value: value,
    });
  },

  onInput: function (e) {
    this.setData({ value: (e.detail && e.detail.value) || '' });
  },

  save: function () {
    var that = this;
    var field = this.data.field;
    var value = (this.data.value || '').trim();
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    var payload = { user_id: userInfo.id };
    if (field === 'nickname') payload.nickname = value || null;
    if (field === 'phone') payload.phone = value || null;
    if (field === 'address') payload.address = value || null;

    wx.showLoading({ title: '保存中...' });
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: function (res) {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          var d = res.data.data;
          var next = { nickname: userInfo.nickname, phone: userInfo.phone, address: userInfo.address };
          if (d.nickname !== undefined) next.nickname = d.nickname;
          if (d.phone !== undefined) next.phone = d.phone;
          if (d.address !== undefined) next.address = d.address;
          wx.setStorageSync('userInfo', Object.assign({}, userInfo, next));
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(function () { wx.navigateBack(); }, 500);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '保存失败', icon: 'none' });
        }
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
