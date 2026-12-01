const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const DasarHukumTemplate = sequelize.define('DasarHukumTemplate', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  sop_title: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  items: {
    type: DataTypes.JSON,
    allowNull: false,
    defaultValue: [],
  },
  is_default: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  created_by: {
    type: DataTypes.STRING(36),
    allowNull: true,
  },
}, {
  tableName: 'dasar_hukum_templates',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = DasarHukumTemplate;
