var app = getApp();

// 职业、偏好时段、菜系/口味预设标签
const OCCUPATION_OPTIONS = [
  '未设置',
  '学生',
  '白领',
  '个体经营者',
  '公务员/事业单位',
  '自由职业',
  '全职主妇/主夫',
  '退休',
  '其他',
];

const TIME_SLOT_OPTIONS = [
  { value: '早餐', label: '早餐' },
  { value: '午餐', label: '午餐' },
  { value: '下午茶', label: '下午茶' },
  { value: '晚餐', label: '晚餐' },
  { value: '夜宵', label: '夜宵' },
];

// 菜系列表（含“其他”“自定义”）
const CUISINE_TYPE_OPTIONS = [
  { value: '川菜', label: '川菜' },
  { value: '粤菜', label: '粤菜' },
  { value: '湘菜', label: '湘菜' },
  { value: '赣菜', label: '赣菜' },
  { value: '鲁菜', label: '鲁菜' },
  { value: '浙菜', label: '浙菜' },
  { value: '闽菜', label: '闽菜' },
  { value: '苏菜', label: '苏菜' },
  { value: '徽菜', label: '徽菜' },
  { value: '东北菜', label: '东北菜' },
  { value: '西北菜', label: '西北菜' },
  { value: '火锅', label: '火锅' },
  { value: '烧烤', label: '烧烤' },
  { value: '小吃快餐', label: '小吃快餐' },
  { value: '甜品饮品', label: '甜品饮品' },
  { value: '日料', label: '日料' },
  { value: '韩餐', label: '韩餐' },
  { value: '东南亚菜', label: '东南亚菜' },
  { value: '其他', label: '其他' },
];

// 口味列表（含“其他”“自定义”）
const FLAVOR_OPTIONS = [
  { value: '清淡', label: '清淡' },
  { value: '微辣', label: '微辣' },
  { value: '中辣', label: '中辣' },
  { value: '重辣', label: '重辣' },
  { value: '偏甜', label: '偏甜' },
  { value: '偏咸', label: '偏咸' },
  { value: '麻辣', label: '麻辣' },
  { value: '酸辣', label: '酸辣' },
  { value: '其他', label: '其他' },
];

Page({
  data: {
    userInfo: null,
    nickname: '',
    phone: '',
    address: '',
    latitude: null,
    longitude: null,
    hasLocation: false,
    max_accept_distance: '',
    age_range: '',
    occupation: '',
    foodie_level: '',
    max_task_distance: '',
    // 旧的自由文本字段保留兼容，但主要使用预设标签
    preferred_time_slots_text: '',
    cuisine_preferences_text: '',
    available_now: false,
    avatar_url: '',
    // 预设标签相关
    occupationOptions: OCCUPATION_OPTIONS,
    occupationIndex: 0,
    timeSlotOptions: TIME_SLOT_OPTIONS.map(function (o) {
      return { value: o.value, label: o.label, selected: false };
    }),
    cuisineTypeOptions: CUISINE_TYPE_OPTIONS.map(function (o) {
      return { value: o.value, label: o.label, selected: false };
    }),
    flavorOptions: FLAVOR_OPTIONS.map(function (o) {
      return { value: o.value, label: o.label, selected: false };
    }),
    showCuisineTypePanel: true,
    showFlavorPanel: true,
  },

  onLoad: function () {
    var userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ userInfo: userInfo });
    this.loadData();
  },

  loadData: function () {
    var baseUrl = app.globalData && app.globalData.baseUrl ? app.globalData.baseUrl : 'http://127.0.0.1:5000';
    var uid = this.data.userInfo.id;
    var that = this;
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'GET',
      data: { user_id: uid, detail: 1 },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          var d = res.data.data;
          var p = d.profile || {};
          var lat = d.last_latitude != null ? Number(d.last_latitude) : null;
          var lng = d.last_longitude != null ? Number(d.last_longitude) : null;
          var slots = p.preferred_time_slots;
          if (typeof slots === 'string') { try { slots = JSON.parse(slots); } catch (e) { slots = []; } }
          var cuis = p.cuisine_preferences;
          if (typeof cuis === 'string') { try { cuis = JSON.parse(cuis); } catch (e) { cuis = []; } }
          // 预设时段/菜系：根据画像勾选
          var timeSlotOptions = TIME_SLOT_OPTIONS.map(function (o) {
            var list = Array.isArray(slots) ? slots : [];
            return { value: o.value, label: o.label, selected: list.indexOf(o.value) !== -1 };
          });
          var cuisineTypeOptions = CUISINE_TYPE_OPTIONS.map(function (o) {
            var list = Array.isArray(cuis) ? cuis : [];
            return { value: o.value, label: o.label, selected: list.indexOf(o.value) !== -1 };
          });
          var flavorOptions = FLAVOR_OPTIONS.map(function (o) {
            var list = Array.isArray(cuis) ? cuis : [];
            return { value: o.value, label: o.label, selected: list.indexOf(o.value) !== -1 };
          });
          // 职业：映射到预设选项
          var occ = p.occupation || '';
          var occIndex = 0;
          if (occ) {
            var idx = OCCUPATION_OPTIONS.indexOf(occ);
            if (idx >= 0) occIndex = idx;
            else occIndex = OCCUPATION_OPTIONS.indexOf('其他');
          }
          that.setData({
            nickname: d.nickname || '',
            phone: d.phone || '',
            address: d.address || '',
            latitude: lat,
            longitude: lng,
            hasLocation: lat != null && lng != null,
            max_accept_distance: d.max_accept_distance != null ? String(d.max_accept_distance) : '',
            avatar_url: d.avatar_url || '',
            age_range: p.age_range || '',
            occupation: p.occupation || '',
            foodie_level: p.foodie_level != null ? String(p.foodie_level) : '',
            max_task_distance: p.max_task_distance != null ? String(p.max_task_distance) : '',
            available_now: !!p.available_now,
            preferred_time_slots_text: '', // 不再直接编辑为自由文本
            cuisine_preferences_text: '',
            timeSlotOptions: timeSlotOptions,
            cuisineTypeOptions: cuisineTypeOptions,
            flavorOptions: flavorOptions,
            occupationIndex: occIndex,
          });
        }
      },
    });
  },

  onNicknameInput: function (e) { this.setData({ nickname: e.detail.value }); },
  onPhoneInput: function (e) { this.setData({ phone: e.detail.value }); },
  onAddressInput: function (e) { this.setData({ address: e.detail.value }); },
  chooseLocation: function () {
    var that = this;
    wx.chooseLocation({
      success: function (res) {
        that.setData({
          address: res.address || '',
          latitude: res.latitude,
          longitude: res.longitude,
          hasLocation: true,
        });
      },
      fail: function (err) {
        if (err.errMsg && err.errMsg.indexOf('cancel') === -1) wx.showToast({ title: '选择位置失败', icon: 'none' });
      },
    });
  },
  onMaxAcceptInput: function (e) { this.setData({ max_accept_distance: e.detail.value }); },
  onAgeRangeInput: function (e) { this.setData({ age_range: e.detail.value }); },
  // 职业改为预设 picker
  onOccupationChange: function (e) {
    var idx = Number(e.detail.value || 0);
    if (isNaN(idx) || idx < 0 || idx >= OCCUPATION_OPTIONS.length) idx = 0;
    this.setData({ occupationIndex: idx });
  },
  onFoodieLevelInput: function (e) { this.setData({ foodie_level: e.detail.value }); },
  onMaxTaskDistanceInput: function (e) { this.setData({ max_task_distance: e.detail.value }); },
  // 偏好时段标签点击
  onTimeSlotTap: function (e) {
    var value = e.currentTarget.dataset.value;
    var list = this.data.timeSlotOptions.map(function (o) {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    this.setData({ timeSlotOptions: list });
  },
  toggleCuisineTypePanel: function () {
    this.setData({ showCuisineTypePanel: !this.data.showCuisineTypePanel });
  },
  toggleFlavorPanel: function () {
    this.setData({ showFlavorPanel: !this.data.showFlavorPanel });
  },
  // 菜系标签点击
  onCuisineTypeTagTap: function (e) {
    var value = e.currentTarget.dataset.value;
    var list = (this.data.cuisineTypeOptions || []).map(function (o) {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    this.setData({ cuisineTypeOptions: list });
  },
  // 口味标签点击
  onFlavorTagTap: function (e) {
    var value = e.currentTarget.dataset.value;
    var list = (this.data.flavorOptions || []).map(function (o) {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    this.setData({ flavorOptions: list });
  },
  onAvailableChange: function (e) { this.setData({ available_now: e.detail.value }); },

  chooseAvatar: function () {
    var that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        var path = res.tempFiles[0].tempFilePath;
        var baseUrl = app.globalData && app.globalData.baseUrl ? app.globalData.baseUrl : 'http://127.0.0.1:5000';
        wx.uploadFile({
          url: baseUrl + '/api/users/upload-avatar',
          filePath: path,
          name: 'file',
          success: function (upRes) {
            try {
              var data = JSON.parse(upRes.data);
              if (data.code === 200 && data.data && data.data.avatar_url) {
                var fullUrl = data.data.avatar_url.indexOf('http') === 0 ? data.data.avatar_url : baseUrl + data.data.avatar_url;
                that.setData({ avatar_url: fullUrl });
              } else {
                wx.showToast({ title: data.message || '上传失败', icon: 'none' });
              }
            } catch (e) {
              wx.showToast({ title: '上传失败', icon: 'none' });
            }
          },
          fail: function () { wx.showToast({ title: '上传失败', icon: 'none' }); },
        });
      },
    });
  },

  submit: function () {
    var baseUrl = app.globalData && app.globalData.baseUrl ? app.globalData.baseUrl : 'http://127.0.0.1:5000';
    var uid = this.data.userInfo.id;
    var nickname = (this.data.nickname || '').trim();
    var phone = (this.data.phone || '').trim();
    var address = (this.data.address || '').trim();
    var maxAccept = (this.data.max_accept_distance || '').trim();
    var avatarUrl = this.data.avatar_url;
    if (avatarUrl && avatarUrl.indexOf('http') !== 0) avatarUrl = baseUrl + (avatarUrl.indexOf('/') === 0 ? avatarUrl : '/' + avatarUrl);
    // 从预设标签中收集偏好时段与菜系/口味
    var timeSlots = (this.data.timeSlotOptions || []).filter(function (o) { return o.selected; }).map(function (o) { return o.value; });
    var cuisines = []
      .concat(
        (this.data.cuisineTypeOptions || []).filter(function (o) { return o.selected; }).map(function (o) { return o.value; }),
        (this.data.flavorOptions || []).filter(function (o) { return o.selected; }).map(function (o) { return o.value; })
      );
    // 职业从预设列表获取
    var occIndex = this.data.occupationIndex || 0;
    var occValue = OCCUPATION_OPTIONS[occIndex] || '';
    if (occValue === '未设置') occValue = null;
    wx.showLoading({ title: '保存中...' });
    var that = this;
    wx.request({
      url: baseUrl + '/api/users/info',
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: {
        user_id: uid,
        nickname: nickname || null,
        phone: phone || null,
        address: address || null,
        avatar_url: avatarUrl || null,
        max_accept_distance: maxAccept ? parseInt(maxAccept, 10) : null,
        last_latitude: that.data.latitude != null ? that.data.latitude : null,
        last_longitude: that.data.longitude != null ? that.data.longitude : null,
      },
      success: function (infoRes) {
        if (infoRes.data && infoRes.data.code !== 200) {
          wx.hideLoading();
          wx.showToast({ title: infoRes.data.message || '保存失败', icon: 'none' });
          return;
        }
        wx.request({
          url: baseUrl + '/api/users/profile',
          method: 'PUT',
          header: { 'content-type': 'application/json' },
          data: {
            user_id: uid,
            age_range: (that.data.age_range || '').trim() || null,
            occupation: occValue,
            foodie_level: that.data.foodie_level ? parseInt(that.data.foodie_level, 10) : null,
            max_task_distance: (that.data.max_task_distance || '').trim() ? parseInt(that.data.max_task_distance.trim(), 10) : null,
            preferred_time_slots: timeSlots.length ? timeSlots : null,
            cuisine_preferences: cuisines.length ? cuisines : null,
            available_now: that.data.available_now,
          },
          success: function (profileRes) {
            wx.hideLoading();
            if (profileRes.data && profileRes.data.code === 200) {
              wx.showToast({ title: '保存成功', icon: 'success' });
              var u = Object.assign({}, that.data.userInfo, { nickname: nickname, phone: phone, address: address, avatar_url: avatarUrl });
              wx.setStorageSync('userInfo', u);
              setTimeout(function () { wx.navigateBack(); }, 800);
            } else {
              wx.showToast({ title: (profileRes.data && profileRes.data.message) || '画像保存失败', icon: 'none' });
            }
          },
          fail: function () { wx.hideLoading(); wx.showToast({ title: '网络错误', icon: 'none' }); },
        });
      },
      fail: function () { wx.hideLoading(); wx.showToast({ title: '网络错误', icon: 'none' }); },
    });
  },
});
