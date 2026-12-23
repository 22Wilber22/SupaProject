-- Solo LOCAL: motoristas de prueba (ids ficticios). Correr después de schema.sql.
insert into auth.users values ('11111111-1111-1111-1111-111111111111','motorista@demo.sv'),('22222222-2222-2222-2222-222222222222','motorista2@demo.sv'),('33333333-3333-3333-3333-333333333333','otro@demo.sv');
insert into vehicles values (2,1,'Micro 2 (prueba)'); insert into vehicle_status(vehicle_id) values (2);
insert into drivers values ('11111111-1111-1111-1111-111111111111','Motorista Demo',1),('22222222-2222-2222-2222-222222222222','Motorista 2 (prueba)',2);
