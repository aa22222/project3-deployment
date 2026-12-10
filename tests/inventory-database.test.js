const { test } = require('node:test');
const assert = require('node:assert/strict');

test('PostgreSQL checkout, live stock, stale saves and cancellation preserve exact inventory', {skip:process.env.REWARDS_DB_TEST !== 'true'}, async () => {
    const {app,pool}=require('../index');
    const {staffCookie}=require('./staff-cookie');
    const connect=pool.connect.bind(pool), query=pool.query.bind(pool);
    let client,server;
    try {
        client=await connect(); const q=client.query.bind(client);
        for(const table of ['menu_section','menu_item','inventory_item','menu_item_ingredient','customer_order','order_item','kitchen_order_status']) {
            await q(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
        }
        await q('SET search_path = pg_temp');
        await q('ALTER TABLE inventory_item ALTER COLUMN quantity_in_stock TYPE NUMERIC(16,6)');
        await q('ALTER TABLE inventory_item ADD COLUMN IF NOT EXISTS stock_version BIGINT NOT NULL DEFAULT 0');
        await q('CREATE TEMP TABLE order_inventory_usage (order_id BIGINT REFERENCES customer_order, inventory_item_id INTEGER REFERENCES inventory_item, quantity NUMERIC(16,6), restored BOOLEAN NOT NULL DEFAULT FALSE, PRIMARY KEY(order_id,inventory_item_id))');
        await q("INSERT INTO menu_section(section_id,name,description,display_order) VALUES (1,'Tea','Test',1)");
        await q("INSERT INTO menu_item(menu_item_id,item_name,current_price,section_id) VALUES (1,'Classic Black Tea',4.50,1),(2,'Bamboo Charcoal Milk Tea',7.50,1),(3,'Water',0,1)");
        const names=['Black Tea','Milk','12 oz Cups','16 oz Cups','Tapioca Pearls','Lychee Jelly','Popping Boba','Egg Pudding','Grass Jelly','Coconut Jelly','Crystal Boba','Vanilla Ice Cream','Napkins'];
        for(let i=0;i<names.length;i++) await q('INSERT INTO inventory_item(inventory_item_id,item_name,item_type,quantity_in_stock,unit) VALUES($1,$2,$3,100,$4)',[i+1,names[i],/Cups|Napkins/.test(names[i])?'supply':i<2?'ingredient':'topping',/Cups/.test(names[i])?'cups':'kg']);
        await q('INSERT INTO menu_item_ingredient VALUES(1,1,0.35),(1,13,1),(2,2,0.3),(2,3,1),(3,3,1)');
        pool.query=q; pool.connect=async()=>({query:q,release(){}});
        server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
        async function request(path,body,method='POST',key) {
            const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{Cookie:staffCookie(),'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
            return {status:response.status,body:await response.json()};
        }
        const regular='Regular (12 oz)',large='Large (16 oz)';
        const buy=(id,size=regular,toppings=[],key)=>request('/orders',{paymentMethod:'Cash',items:[{menuItemId:id,quantity:1,customizations:[...(size?[size]:[]),...toppings]}]},'POST',key);
        const stock=async id=>Number((await q('SELECT quantity_in_stock FROM inventory_item WHERE inventory_item_id=$1',[id])).rows[0].quantity_in_stock);
        const reset=()=>q('UPDATE inventory_item SET quantity_in_stock=100,stock_version=stock_version+1');
        let before=await stock(3), res=await buy(2);
        assert.equal(res.status,200);assert.equal(before-await stock(3),1);
        await reset();await buy(2,large);assert.equal(await stock(3),100);assert.equal(await stock(4),99);assert.equal(await stock(2),99.6);
        for(const [topping,id,amount] of [['Boba',5,.05],['Lychee Jelly',6,.04],['Mango Popping Boba',7,.05],['Pudding',8,.05],['Grass Jelly',9,.04],['Coconut Jelly',10,.04],['Vanilla Ice Cream',12,.07]]) {
            await reset();assert.equal((await buy(1,regular,[topping])).status,200);assert.ok(Math.abs((100-await stock(id))-amount)<1e-8);
            await q('UPDATE inventory_item SET quantity_in_stock=0 WHERE inventory_item_id=$1',[id]);
            assert.equal((await buy(1,regular,[topping])).status,400);
            assert.equal((await request('/api/stock',null,'GET')).body.find(item=>item.menuItemId===1).unavailableToppings.includes(topping),true);
        }
        await reset();
        const inventory=(await request('/api/inventory',null,'GET')).body;
        const version=inventory.find(item=>item.inventory_item_id===3).stock_version;
        const key='inventory-stock-retry-0001';res=await buy(1,regular,[],key);assert.equal(res.status,200);
        const duplicate=await buy(1,regular,[],key);assert.equal(duplicate.body.orderId,res.body.orderId);assert.equal(await stock(3),99);
        assert.equal((await request('/api/inventory/3',{quantity:100,version},'PATCH')).status,409);assert.equal(await stock(3),99);
        // Later recipe changes must not affect the amount restored for this order.
        await q('UPDATE menu_item_ingredient SET quantity_required=.7 WHERE menu_item_id=1 AND inventory_item_id=1');
        assert.equal((await request(`/api/kitchen/orders/${res.body.orderId}/status`,{status:'Cancelled'},'PATCH')).status,200);
        assert.equal(await stock(3),100);assert.equal(await stock(1),100);
        await request(`/api/kitchen/orders/${res.body.orderId}/status`,{status:'Cancelled'},'PATCH');assert.equal(await stock(3),100);
        assert.equal((await request(`/api/kitchen/orders/${res.body.orderId}/status`,{status:'New'},'PATCH')).status,409);
        await q('UPDATE menu_item_ingredient SET quantity_required=.0049 WHERE menu_item_id=1 AND inventory_item_id=1');
        await reset();assert.equal((await buy(1)).status,200);assert.equal(await stock(1),99.9951);
        await reset();await q('UPDATE inventory_item SET quantity_in_stock=0 WHERE inventory_item_id IN(3,4)');
        assert.equal((await request('/api/stock',null,'GET')).body.find(item=>item.menuItemId===1).available,false);
        const beforeFailure=await stock(1);assert.equal((await buy(1)).status,400);assert.equal(await stock(1),beforeFailure);
        await reset();await q('UPDATE inventory_item SET quantity_in_stock=0 WHERE inventory_item_id=2');
        const count=Number((await q('SELECT count(*) n FROM customer_order')).rows[0].n);
        const failed=await request('/orders',{paymentMethod:'Cash',items:[{menuItemId:1,quantity:1,customizations:[regular]},{menuItemId:2,quantity:1,customizations:[regular]}]});
        assert.equal(failed.status,400);assert.equal(await stock(3),100);assert.equal(await stock(1),100);
        assert.equal(Number((await q('SELECT count(*) n FROM customer_order')).rows[0].n),count);
    } finally {
        if(server)await new Promise(r=>server.close(r));
        pool.connect=connect;pool.query=query;
        if(client){await client.query('ROLLBACK').catch(()=>{});await client.query('DISCARD TEMP');client.release();}
        await pool.end();
    }
});
