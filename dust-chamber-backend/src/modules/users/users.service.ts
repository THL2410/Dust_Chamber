import { Injectable, ForbiddenException } from "@nestjs/common"; // <-- Import thêm ForbiddenException
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { InjectRepository } from "@nestjs/typeorm";
import { User,UserRole } from "./entities/user.entity";
import { Repository } from "typeorm";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "commons/error";
import * as bcrypt from "bcrypt";

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async create(createUserDto: CreateUserDto) {
    const { password, email, role, ...restData } = createUserDto;
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await this.usersRepository.findOne({
      where: { email: normalizedEmail },
    });
    if (existingUser) {
      throw new ConflictException("Email này đã được sử dụng");
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const newUser = this.usersRepository.create({
      email: normalizedEmail,
      passwordHash,
      ...restData,
      role: role as UserRole,
    });
    const savedUser = await this.usersRepository.save(newUser);

    const { passwordHash: _, ...result } = savedUser;
    return result;
  }

  findAll(): Promise<User[]> {
    return this.usersRepository.find({ order: { id: "ASC" } });
  }

  async findOne(id: number): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`Không tìm thấy người dùng có id ${id}`);
    }
    return user;
  }

  async update(id: number, updateUserDto: UpdateUserDto, currentUser: any) {
    if (currentUser.role !== "admin" && currentUser.id !== id) {
      throw new ForbiddenException(
          "Bạn không có quyền chỉnh sửa thông tin của người khác.",
      );
    }

    const user = await this.findOne(id);

    if (updateUserDto.fullName) {
      user.fullName = updateUserDto.fullName;
    }

    if (updateUserDto.phone !== undefined) {
      user.phone = updateUserDto.phone;
    }

    if (updateUserDto.email !== undefined) {
      user.email = updateUserDto.email;
    }

    if (updateUserDto.role && currentUser.role === "admin") {
      user.role = updateUserDto.role.toLowerCase() as UserRole;
    }
    const updatedUser = await this.usersRepository.save(user);
    const { passwordHash: _, ...result } = updatedUser;
    return result;
  }

  async remove(id: number, currentUser: any) {
    if (currentUser.role !== 'admin' && currentUser.id !== id) {
      throw new ForbiddenException('Bạn không có quyền thay đổi trạng thái tài khoản của người khác.');
    }

    if (currentUser.role === 'admin' && currentUser.id === id) {
      throw new ForbiddenException('Admin không thể tự khóa tài khoản đang đăng nhập.');
    }

    const user = await this.findOne(id);
    user.isActive = !user.isActive;

    const updatedUser = await this.usersRepository.save(user);
    const { passwordHash: _, ...result } = updatedUser;
    return result;
  }

  async hardRemove(id: number, currentUser: any) {
    if (currentUser.id === id) {
      throw new ForbiddenException('Không thể tự xóa vĩnh viễn tài khoản đang đăng nhập.');
    }

    await this.findOne(id);
    await this.usersRepository.delete(id);
    return {
      statusCode: 200,
      message: `Đã xóa thành công người dùng có ID là ${id}`,
    };
  }
}
