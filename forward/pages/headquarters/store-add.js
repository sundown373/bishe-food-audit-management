const app = getApp();

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

// 店铺菜系/口味预设标签（与用户偏好尽量保持一致）
const STORE_CUISINE_TYPE_OPTIONS = [
  '川菜', '粤菜', '湘菜', '赣菜', '鲁菜', '浙菜', '闽菜', '苏菜', '徽菜',
  '东北菜', '西北菜', '火锅', '烧烤', '小吃快餐', '甜品饮品', '日料', '韩餐', '东南亚菜',
  '其他', '自定义',
];

const STORE_FLAVOR_OPTIONS = [
  '清淡', '微辣', '中辣', '重辣', '偏甜', '偏咸', '麻辣', '酸辣',
  '其他', '自定义',
];

Page({
  data: {
    name: '',
    address: '',
    detail_address: '',
    phone: '',
    description: '',
    latitude: null,
    longitude: null,
    hasLocation: false,
    weekdays: WEEKDAY_LABELS.map((label, index) => ({ key: index, label, selected: false })),
    openTime: '',
    closeTime: '',
    // 菜系/口味：使用预设标签多选
    cuisineTypeOptions: STORE_CUISINE_TYPE_OPTIONS.map(function (v) {
      return { value: v, label: v, selected: false };
    }),
    flavorOptions: STORE_FLAVOR_OPTIONS.map(function (v) {
      return { value: v, label: v, selected: false };
    }),
    cuisineList: [],
    signatureDishes: [],
    dishInput: '',
    showCuisineTypePanel: true,
    showFlavorPanel: true,
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    this.setData({ userInfo });
  },

  onNameInput(e) {
    this.setData({ name: (e.detail && e.detail.value) || '' });
  },
  onAddressInput(e) {
    this.setData({ address: (e.detail && e.detail.value) || '' });
  },
  onDetailAddressInput(e) {
    this.setData({ detail_address: (e.detail && e.detail.value) || '' });
  },
  onPhoneInput(e) {
    this.setData({ phone: (e.detail && e.detail.value) || '' });
  },
  onDescriptionInput(e) {
    this.setData({ description: (e.detail && e.detail.value) || '' });
  },

  onWeekdayTap(e) {
    const index = e.currentTarget.dataset.index;
    const weekdays = this.data.weekdays.slice();
    weekdays[index].selected = !weekdays[index].selected;
    this.setData({ weekdays });
  },
  onOpenTimeChange(e) {
    this.setData({ openTime: (e.detail && e.detail.value) || '' });
  },
  onCloseTimeChange(e) {
    this.setData({ closeTime: (e.detail && e.detail.value) || '' });
  },
  buildBusinessHours() {
    const { weekdays, openTime, closeTime } = this.data;
    const selected = weekdays.filter((w) => w.selected);
    if (selected.length === 0 || !openTime || !closeTime) return null;
    const text = openTime + '-' + closeTime;
    if (selected.length === 7) return '周一至周日 ' + text;
    return selected.map((w) => w.label).join('、') + ' ' + text;
  },
  toggleCuisineTypePanel() {
    this.setData({ showCuisineTypePanel: !this.data.showCuisineTypePanel });
  },
  toggleFlavorPanel() {
    this.setData({ showFlavorPanel: !this.data.showFlavorPanel });
  },
  // 预设菜系标签点击
  onCuisineTypeTagTap(e) {
    const value = e.currentTarget.dataset.value;
    const options = (this.data.cuisineTypeOptions || []).map((o) => {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    const selectedTypes = options.filter((o) => o.selected).map((o) => o.value);
    const selectedFlavors = (this.data.flavorOptions || []).filter((o) => o.selected).map((o) => o.value);
    this.setData({ cuisineTypeOptions: options, cuisineList: selectedTypes.concat(selectedFlavors) });
  },
  // 预设口味标签点击
  onFlavorTagTap(e) {
    const value = e.currentTarget.dataset.value;
    const options = (this.data.flavorOptions || []).map((o) => {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    const selectedFlavors = options.filter((o) => o.selected).map((o) => o.value);
    const selectedTypes = (this.data.cuisineTypeOptions || []).filter((o) => o.selected).map((o) => o.value);
    this.setData({ flavorOptions: options, cuisineList: selectedTypes.concat(selectedFlavors) });
  },
  onDishInput(e) {
    this.setData({ dishInput: (e.detail && e.detail.value) || '' });
  },
  confirmDish() {
    const raw = (this.data.dishInput || '').trim();
    if (!raw) return;
    const signatureDishes = this.data.signatureDishes.concat([raw]);
    this.setData({ signatureDishes, dishInput: '' });
  },
  removeDish(e) {
    const index = e.currentTarget.dataset.index;
    if (index == null) return;
    const signatureDishes = this.data.signatureDishes.slice();
    signatureDishes.splice(index, 1);
    this.setData({ signatureDishes });
  },

  chooseLocation() {
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          address: res.address || '',
          detail_address: res.address || '',
          latitude: res.latitude,
          longitude: res.longitude,
          hasLocation: true,
        });
      },
      fail: (err) => {
        if (err.errMsg && err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择位置失败', icon: 'none' });
        }
      },
    });
  },

  validate() {
    const { name, address, latitude, longitude, phone } = this.data;
    const n = (name || '').trim();
    if (!n) {
      wx.showToast({ title: '请填写店铺名称', icon: 'none' });
      return false;
    }
    const a = (address || '').trim();
    if (!a) {
      wx.showToast({ title: '请在地图上选择位置或填写地址', icon: 'none' });
      return false;
    }
    if (latitude == null || longitude == null) {
      wx.showToast({ title: '请在地图上选择位置以获取经纬度', icon: 'none' });
      return false;
    }
    if (phone && phone.trim()) {
      const p = phone.trim().replace(/\s/g, '');
      if (!/^1\d{10}$/.test(p) && !/^\d{3,4}-?\d{7,8}$/.test(p)) {
        wx.showToast({ title: '请输入正确的手机号或固话', icon: 'none' });
        return false;
      }
    }
    return true;
  },

  onSubmit() {
    if (!this.validate()) return;
    const userInfo = this.data.userInfo;
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    const { name, address, detail_address, phone, description, latitude, longitude, cuisineList, signatureDishes } = this.data;
    const payload = {
      name: (name || '').trim(),
      address: (address || '').trim(),
      headquarters_id: userInfo.id,
      latitude: Number(latitude),
      longitude: Number(longitude),
    };
    if ((detail_address || '').trim()) payload.detail_address = (detail_address || '').trim();
    if ((phone || '').trim()) payload.phone = (phone || '').trim().replace(/\s/g, '');
    if ((description || '').trim()) payload.description = (description || '').trim();
    const businessHours = this.buildBusinessHours();
    if (businessHours) payload.business_hours = businessHours;
    if (cuisineList && cuisineList.length) payload.cuisine = cuisineList;
    if (signatureDishes && signatureDishes.length) payload.signature_dishes = signatureDishes;

    wx.showLoading({ title: '提交中...' });
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/stores`,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 800);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '添加失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
