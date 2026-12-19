import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { HouseholdMember } from "./entities/household-member.entity";
import { HouseholdMembersController } from "./household-members.controller";
import { HouseholdMembersService } from "./household-members.service";

/**
 * The people in the owner's household (docs/specs/household-members.md).
 * Accounts reference a member; the account service checks ownership with
 * `assertHouseholdMemberOwned`, a plain function, so nothing imports this
 * module back.
 */
@Module({
  imports: [TypeOrmModule.forFeature([HouseholdMember])],
  providers: [HouseholdMembersService],
  controllers: [HouseholdMembersController],
})
export class HouseholdMembersModule {}
