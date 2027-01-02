import {test} from "node:test";
import assert from "node:assert/strict";
import {renderStorefront} from "../src/storefront.js";
test("sale, coupon and additional physical category remain separate without invented item price",()=>{
 const p={market:"IN",region:"India",currency:"INR",price_source:"cuelinks_discount_price",public_offer_verified:true,affiliate_verified:true,link_status:"verified_cuelinks",source_offer_created_at:"2027-01-01T00:01:00Z",source_offer_start_date:"2027-01-01",end_date:"2027-12-31",url:"https://clnk.in/?cid=1"};
 const rows=[{...p,id:"cue-1",title:"Storewide sale",offer_kind:"sale",category:"Sales",price:"₹999"},{...p,id:"cue-2",title:"Garden tool",offer_kind:"product",category:"Other Deals"},{...p,id:"cue-3",title:"Coupon promotion",offer_kind:"coupon",category:"Coupons",coupon_code:"SAVE 10+"}];
 const render=t=>renderStorefront(rows,new URL("https://demo-shop.pages.dev"),new URLSearchParams("type="+t),"",{},Date.parse("2027-01-02T00:00:00Z"));
 assert.match(render("sales"),/Storewide sale/);assert.doesNotMatch(render("sales"),/₹999|Garden tool|Coupon promotion/);
 assert.match(render("products"),/Garden tool/);assert.match(render("coupons"),/SAVE 10\+/);
});
