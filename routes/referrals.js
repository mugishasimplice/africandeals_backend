const express = require('express');
const router = express.Router();
const { requireAuth } = require('./auth');
const pool = require('../db');

// POST /api/referrals/track-generation - Track when a referral link is generated
router.post('/track-generation', requireAuth, async (req, res) => {
  try {
    const { userId, productId, platform, referralCode, generatedAt } = req.body;
    
    // Insert referral generation record
    await pool.query(`
      INSERT INTO referral_links (
        user_id, product_id, referral_code, platform, generated_at, status
      ) VALUES (?, ?, ?, ?, ?, 'active')
    `, [userId, productId, referralCode, platform, generatedAt]);
    
    res.json({ 
      success: true, 
      message: 'Referral link generation tracked successfully',
      referralCode: referralCode
    });
    
  } catch (error) {
    console.error('Error tracking referral generation:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to track referral generation' 
    });
  }
});

// POST /api/referrals/track-purchase - Track when someone makes a purchase through referral
router.post('/track-purchase', async (req, res) => {
  try {
    const { referralCode, orderId, purchaseAmount, purchasedAt } = req.body;
    
    // Find the referral link
    const [referralLinks] = await pool.query(`
      SELECT rl.*, u.name as referrer_name, u.email as referrer_email
      FROM referral_links rl
      JOIN users u ON rl.user_id = u.id
      WHERE rl.referral_code = ? AND rl.status = 'active'
    `, [referralCode]);
    
    if (referralLinks.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Referral code not found or inactive' 
      });
    }
    
    const referralLink = referralLinks[0];
    
    // Calculate commission (15% of 21% platform margin)
    const platformMargin = purchaseAmount * 0.21;
    const referralCommission = platformMargin * 0.15;
    
    // Insert referral purchase record
    await pool.query(`
      INSERT INTO referral_purchases (
        referral_link_id, order_id, purchase_amount, commission_amount, 
        purchased_at, status
      ) VALUES (?, ?, ?, ?, ?, 'pending')
    `, [referralLink.id, orderId, purchaseAmount, referralCommission, purchasedAt]);
    
    // Update referral link usage count
    await pool.query(`
      UPDATE referral_links 
      SET usage_count = usage_count + 1, last_used_at = NOW()
      WHERE id = ?
    `, [referralLink.id]);
    
    // Create commission transaction for the referrer
    await pool.query(`
      INSERT INTO commission_transactions (
        order_id, agent_id, commission_type, amount, percentage, 
        base_amount, status, created_at
      ) VALUES (?, ?, 'referral_commission', ?, 15.0, ?, 'pending', NOW())
    `, [orderId, referralLink.user_id, referralCommission, platformMargin]);
    
    // Create agent earnings record
    await pool.query(`
      INSERT INTO agent_earnings (
        agent_id, order_id, amount, earnings_type, status, created_at
      ) VALUES (?, ?, ?, 'referral', 'pending', NOW())
    `, [referralLink.user_id, orderId, referralCommission]);
    
    res.json({ 
      success: true, 
      message: 'Referral purchase tracked successfully',
      commission: referralCommission,
      referrer: {
        id: referralLink.user_id,
        name: referralLink.referrer_name
      }
    });
    
  } catch (error) {
    console.error('Error tracking referral purchase:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to track referral purchase' 
    });
  }
});

// GET /api/referrals/my-referrals - Get user's referral statistics
router.get('/my-referrals', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Get referral links statistics
    const [referralStats] = await pool.query(`
      SELECT 
        COUNT(rl.id) as total_links_generated,
        SUM(rl.usage_count) as total_clicks,
        COUNT(rp.id) as total_purchases,
        SUM(rp.commission_amount) as total_commissions_earned,
        SUM(CASE WHEN rp.status = 'paid' THEN rp.commission_amount ELSE 0 END) as paid_commissions,
        SUM(CASE WHEN rp.status = 'pending' THEN rp.commission_amount ELSE 0 END) as pending_commissions
      FROM referral_links rl
      LEFT JOIN referral_purchases rp ON rl.id = rp.referral_link_id
      WHERE rl.user_id = ?
    `, [userId]);
    
    // Get recent referral activities
    const [recentActivities] = await pool.query(`
      SELECT 
        rl.referral_code,
        rl.platform,
        rl.generated_at,
        rl.usage_count,
        rp.purchase_amount,
        rp.commission_amount,
        rp.purchased_at,
        rp.status as purchase_status,
        p.name as product_name
      FROM referral_links rl
      LEFT JOIN referral_purchases rp ON rl.id = rp.referral_link_id
      LEFT JOIN products p ON rl.product_id = p.id
      WHERE rl.user_id = ?
      ORDER BY rl.generated_at DESC
      LIMIT 20
    `, [userId]);
    
    res.json({
      success: true,
      statistics: referralStats[0] || {
        total_links_generated: 0,
        total_clicks: 0,
        total_purchases: 0,
        total_commissions_earned: 0,
        paid_commissions: 0,
        pending_commissions: 0
      },
      recent_activities: recentActivities
    });
    
  } catch (error) {
    console.error('Error fetching referral statistics:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch referral statistics' 
    });
  }
});

// GET /api/referrals/earnings - Get detailed earnings breakdown
router.get('/earnings', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;
    
    // Get detailed earnings with order information
    const [earnings] = await pool.query(`
      SELECT 
        ae.id,
        ae.amount,
        ae.status,
        ae.created_at,
        ae.paid_at,
        o.order_number,
        o.total_amount as order_total,
        rp.purchase_amount,
        rl.referral_code,
        p.name as product_name,
        u.name as buyer_name
      FROM agent_earnings ae
      JOIN orders o ON ae.order_id = o.id
      JOIN referral_purchases rp ON o.id = rp.order_id
      JOIN referral_links rl ON rp.referral_link_id = rl.id
      LEFT JOIN products p ON rl.product_id = p.id
      LEFT JOIN users u ON o.user_id = u.id
      WHERE ae.agent_id = ? AND ae.earnings_type = 'referral'
      ORDER BY ae.created_at DESC
      LIMIT ? OFFSET ?
    `, [userId, parseInt(limit), parseInt(offset)]);
    
    // Get total count for pagination
    const [countResult] = await pool.query(`
      SELECT COUNT(*) as total
      FROM agent_earnings ae
      WHERE ae.agent_id = ? AND ae.earnings_type = 'referral'
    `, [userId]);
    
    res.json({
      success: true,
      earnings: earnings,
      pagination: {
        current_page: parseInt(page),
        total_pages: Math.ceil(countResult[0].total / limit),
        total_records: countResult[0].total,
        per_page: parseInt(limit)
      }
    });
    
  } catch (error) {
    console.error('Error fetching referral earnings:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch referral earnings' 
    });
  }
});

// POST /api/referrals/share-product - Generate a shareable referral link for a product
router.post('/share-product', requireAuth, async (req, res) => {
  try {
    const { product_id, platform } = req.body || {};
    if (!product_id) {
      return res.status(400).json({ success: false, error: 'product_id is required' });
    }

    const userId = req.user.id;

    // Build base URL
    const host = req.headers.host;
    const protocolHeader = req.headers['x-forwarded-proto'];
    const protocol = protocolHeader ? protocolHeader.split(',')[0] : (req.secure ? 'https' : 'http');
    const baseUrl = `${protocol}://${host}`;

    // Create referral code and share URL
    const referralCode = `REF-${userId}-${product_id}-${Date.now().toString().slice(-6)}`;
    const shareUrl = `${baseUrl}/buyer/product-detail.html?id=${encodeURIComponent(product_id)}&ref=${encodeURIComponent(referralCode)}`;

    // Persist (best effort)
    try {
      await pool.query(
        `INSERT INTO referral_links (user_id, product_id, referral_code, platform, generated_at, status, usage_count)
         VALUES (?, ?, ?, ?, NOW(), 'active', 0)`,
        [userId, product_id, platform || 'copy_link', referralCode]
      );
    } catch (dbErr) {
      console.warn('[REFERRALS] Could not insert referral_links record:', dbErr.message);
      // Continue; link can still be used without DB record
    }

    // Build platform-specific share URL
    const encodedShare = encodeURIComponent(shareUrl);
    const msg = encodeURIComponent('Check out this product on African Deals Domain!');
    let platformUrl = shareUrl;
    switch ((platform || '').toLowerCase()) {
      case 'whatsapp':
        platformUrl = `https://wa.me/?text=${msg}%20${encodedShare}`;
        break;
      case 'facebook':
        platformUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedShare}`;
        break;
      case 'twitter':
      case 'x':
        platformUrl = `https://twitter.com/intent/tweet?url=${encodedShare}&text=${msg}`;
        break;
      case 'telegram':
        platformUrl = `https://t.me/share/url?url=${encodedShare}&text=${msg}`;
        break;
      case 'linkedin':
        platformUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedShare}`;
        break;
      case 'email':
        platformUrl = `mailto:?subject=${encodeURIComponent('Great Product on ADD')}&body=${msg}%20${encodedShare}`;
        break;
      case 'copy_link':
      default:
        platformUrl = shareUrl;
    }

    return res.json({
      success: true,
      share_url: shareUrl,
      platform_url: platformUrl,
      referral_code: referralCode
    });
  } catch (error) {
    console.error('Error generating share-product link:', error);
    return res.status(500).json({ success: false, error: 'Failed to generate share link' });
  }
});

// POST /api/referrals/track-click - Increment click count for a referral link
router.post('/track-click', async (req, res) => {
  try {
    const { referral_code } = req.body || {};
    if (!referral_code) {
      return res.status(400).json({ success: false, error: 'referral_code is required' });
    }

    await pool.query(
      `UPDATE referral_links SET usage_count = usage_count + 1, last_used_at = NOW() WHERE referral_code = ?`,
      [referral_code]
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Error tracking referral click:', error);
    return res.status(500).json({ success: false, error: 'Failed to track click' });
  }
});

// POST /api/referrals/session/update - No-op session tracker (prevents 404s)
router.post('/session/update', async (req, res) => {
  try {
    // Optionally persist minimal info later
    return res.json({ success: true });
  } catch (error) {
    return res.json({ success: true });
  }
});

module.exports = router;